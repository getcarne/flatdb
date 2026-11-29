# flatdb native addon: WAL-based embedded data stores over boogie.
#
# One shared library exposing six stores (kv, docs, rdbms, vector,
# columnar, graph). Every `*Open` returns an integer handle; the JS
# wrapper (`index.js`) groups the flat functions into namespaces
# (`kv`, `rdbms`, `docs`, `vector`, `columnar`, `graph`) and presents
# each handle as a class instance, so JS never sees raw ids.
#
# All registry access and store operations serialize through one
# process-wide lock: boogie's disk stores are not thread-safe by
# default, and carne http workers resolve concurrently. Values cross
# the boundary as JSON (`NimValue` in, JsonNode out); wrong shapes
# throw TypeError with the `fn:` prefix like std modules.

import std/[json, locks, options, strutils, tables]

import carne/api/addon

import boogie/stores/kv as kvstore
import boogie/stores/docstore as docstore
import boogie/stores/rdbms as rdbms
import boogie/stores/vectorstore as vecstore
import boogie/stores/columnar as colstore
import boogie/stores/graphstore as graphstore
import boogie/rdbms_types as rtypes

# -- registries ------------------------------------------------------

var flatLock: Lock
var flatLockState = 0

proc ensureFlatLock() =
  if flatLockState != 2:
    if flatLockState == 0:
      flatLockState = 1
      initLock(flatLock)
      flatLockState = 2
    else:
      while flatLockState != 2:
        cpuRelax()

type
  DocsBox = ref object
    s: docstore.DocumentStore
  ColBox = ref object
    s: colstore.ColumnarStore

var kvReg: Table[int, kvstore.KvStore]
var docsReg: Table[int, DocsBox]
var rdbmsReg: Table[int, rdbms.Store]
var vecReg: Table[int, vecstore.VectorStore]
var colReg: Table[int, ColBox]
var graphReg: Table[int, graphstore.GraphStore]
var nextFlatId = 1

proc takeId(): int =
  result = nextFlatId
  inc nextFlatId

proc kvOf(h: int, fname: string): kvstore.KvStore =
  if not kvReg.hasKey(h):
    raise newException(CatchableError, fname & ": unknown kv handle " & $h)
  kvReg[h]

proc docsOf(h: int, fname: string): var docstore.DocumentStore =
  if not docsReg.hasKey(h):
    raise newException(CatchableError, fname & ": unknown docs handle " & $h)
  docsReg[h].s

proc rdbmsOf(h: int, fname: string): rdbms.Store =
  if not rdbmsReg.hasKey(h):
    raise newException(CatchableError, fname & ": unknown rdbms handle " & $h)
  rdbmsReg[h]

proc vecOf(h: int, fname: string): vecstore.VectorStore =
  if not vecReg.hasKey(h):
    raise newException(CatchableError, fname & ": unknown vector handle " & $h)
  vecReg[h]

proc colOf(h: int, fname: string): var colstore.ColumnarStore =
  if not colReg.hasKey(h):
    raise newException(CatchableError,
      fname & ": unknown columnar handle " & $h)
  colReg[h].s

proc graphOf(h: int, fname: string): graphstore.GraphStore =
  if not graphReg.hasKey(h):
    raise newException(CatchableError, fname & ": unknown graph handle " & $h)
  graphReg[h]

# -- NimValue helpers -------------------------------------------------

proc optBool(v: NimValue, key: string, dflt = false): bool =
  let f = v.getOpt(key, NimValue(kind: nvkBool, b: dflt))
  case f.kind
  of nvkBool: f.b
  of nvkNull, nvkUndefined: dflt
  else: raise newException(CatchableError,
    "option \"" & key & "\" must be a boolean")

proc optStr(v: NimValue, key: string, dflt = ""): string =
  let f = v.getOpt(key, NimValue(kind: nvkString, s: dflt))
  case f.kind
  of nvkString: f.s
  of nvkNull, nvkUndefined: dflt
  else: raise newException(CatchableError,
    "option \"" & key & "\" must be a string")

proc optInt(v: NimValue, key: string, dflt = 0): int =
  let f = v.getOpt(key, NimValue(kind: nvkInt, i: dflt.int64))
  case f.kind
  of nvkInt: int(f.i)
  of nvkNull, nvkUndefined: dflt
  else: raise newException(CatchableError,
    "option \"" & key & "\" must be an integer")

proc reqObject(v: NimValue, fname, what: string): NimValue =
  if v.kind != nvkObject:
    raise newException(CatchableError,
      fname & ": " & what & " must be an object")
  v

proc reqArray(v: NimValue, fname, what: string): seq[NimValue] =
  if v.kind != nvkArray:
    raise newException(CatchableError,
      fname & ": " & what & " must be an array")
  v.arr

proc nimToValue(v: NimValue, fname: string): rtypes.Value =
  ## JS scalar/container -> boogie row Value.
  case v.kind
  of nvkString: rtypes.newTextValue(v.s)
  of nvkInt: rtypes.newIntValue(v.i)
  of nvkFloat: rtypes.newFloatValue(v.f)
  of nvkBool: rtypes.newBoolValue(v.b)
  of nvkNull, nvkUndefined: rtypes.newNullValue()
  of nvkArray, nvkObject: rtypes.newJSONValue(toJsonNode(v))
  else: raise newException(CatchableError,
    fname & ": unsupported value (functions and symbols cannot be stored)")

proc valueToJson(v: rtypes.Value): JsonNode =
  case v.kind
  of rtypes.dtNull: newJNull()
  of rtypes.dtInt: newJInt(v.intVal)
  of rtypes.dtFloat: newJFloat(v.floatVal)
  of rtypes.dtBool: newJBool(v.boolVal)
  of rtypes.dtText: newJString(v.strVal)
  of rtypes.dtJson:
    try: parseJson(v.jsonVal)
    except JsonParsingError: newJString(v.jsonVal)

proc rowToJson(row: rtypes.RowData): JsonNode =
  result = newJObject()
  for k, v in row:
    result[k] = valueToJson(v)

proc nimToFloat32s(v: NimValue, fname, what: string): seq[float32] =
  for item in reqArray(v, fname, what):
    case item.kind
    of nvkInt: result.add(item.i.float32)
    of nvkFloat: result.add(item.f.float32)
    else: raise newException(CatchableError,
      fname & ": " & what & " must be an array of numbers")

proc nimToStrings(v: NimValue, fname, what: string): seq[string] =
  for item in reqArray(v, fname, what):
    if item.kind != nvkString:
      raise newException(CatchableError,
        fname & ": " & what & " must be an array of strings")
    result.add(item.s)

proc parsePkMode(s: string, fname: string): rdbms.PrimaryKeyMode =
  case s.strip().toLowerAscii()
  of "", "serial": rdbms.pkmSerial
  of "manual": rdbms.pkmManual
  else: raise newException(CatchableError,
    fname & ": unknown pkMode \"" & s & "\" (want serial or manual)")

proc parseRdbmsType(s, fname: string): rtypes.DataType =
  case s.strip().toLowerAscii()
  of "int", "integer": rtypes.dtInt
  of "float", "real", "number": rtypes.dtFloat
  of "bool", "boolean": rtypes.dtBool
  of "text", "string": rtypes.dtText
  of "json": rtypes.dtJson
  else: raise newException(CatchableError,
    fname & ": unknown column type \"" & s &
    "\" (want int, float, bool, text or json)")

proc parseColType(s, fname: string): colstore.ColumnType =
  case s.strip().toLowerAscii()
  of "int64", "int", "integer": colstore.ctInt64
  of "float64", "float", "number": colstore.ctFloat64
  of "bool", "boolean": colstore.ctBool
  of "string", "text": colstore.ctString
  of "json": colstore.ctJson
  else: raise newException(CatchableError,
    fname & ": unknown column type \"" & s &
    "\" (want int64, float64, bool, string or json)")

proc parseFilterOp(s, fname: string): colstore.FilterOp =
  case s.strip().toLowerAscii()
  of "eq", "=", "==": colstore.foEq
  of "ne", "!=", "<>": colstore.foNe
  of "gt", ">": colstore.foGt
  of "gte", ">=": colstore.foGte
  of "lt", "<": colstore.foLt
  of "lte", "<=": colstore.foLte
  of "in": colstore.foIn
  else: raise newException(CatchableError,
    fname & ": unknown filter op \"" & s &
    "\" (want eq, ne, gt, gte, lt, lte or in)")

proc parseAggKind(s, fname: string): colstore.AggKind =
  case s.strip().toLowerAscii()
  of "count": colstore.akCount
  of "sum": colstore.akSum
  of "min": colstore.akMin
  of "max": colstore.akMax
  of "avg": colstore.akAvg
  else: raise newException(CatchableError,
    fname & ": unknown aggregate \"" & s &
    "\" (want count, sum, min, max or avg)")

proc parseMetric(s: string): vecstore.DistanceMetric =
  case s.strip().toLowerAscii()
  of "dot": vecstore.dmDot
  of "l2": vecstore.dmL2
  else: vecstore.dmCosine

proc nodeToJson(n: graphstore.GraphNode): JsonNode =
  %*{"id": int64(n.id), "labels": n.labels, "props": n.props}

proc relToJson(r: graphstore.Relationship): JsonNode =
  %*{"id": int64(r.id), "fromId": int64(r.fromId), "toId": int64(r.toId),
    "type": r.relType, "props": r.props}

# -- addon ------------------------------------------------------------

newAddon("flatdb", "0.1.0"):
  exportObject:
    property version = "0.1.0"

    # -- kv ---------------------------------------------------------
    registerFn kvOpen(path: string, opts ?: NimValue):
      ## kvOpen(path [, {memory, wal}]) -> handle int
      try:
        ensureFlatLock()
        let memory = path == "" or path == ":memory:" or
          (opts.kind == nvkObject and optBool(opts, "memory"))
        let wal = optBool(opts, "wal", true)
        let s =
          if memory: kvstore.newInMemoryKvStore()
          else: kvstore.newKvStore(path, kvstore.ksmDisk, enableWal = wal)
        acquire(flatLock)
        try:
          let id = takeId()
          kvReg[id] = s
          return toJS(ctx, id)
        finally:
          release(flatLock)
      except CatchableError as e:
        throwError(ctx, "kvOpen: " & e.msg, exception)
        return nil

    registerFn kvPut(h: int, key: string, value: string):
      ## kvPut(handle, key, value)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          kvOf(h, "kvPut").put(key, value)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "kvPut: " & e.msg, exception)
        return nil

    registerFn kvGet(h: int, key: string):
      ## kvGet(handle, key) -> string | null
      try:
        ensureFlatLock()
        var found = options.none(string)
        acquire(flatLock)
        try:
          found = kvOf(h, "kvGet").get(key)
        finally:
          release(flatLock)
        if found.isSome:
          return toJS(ctx, found.get())
        return JSValueMakeNull(ctx)
      except CatchableError as e:
        throwError(ctx, "kvGet: " & e.msg, exception)
        return nil

    registerFn kvHas(h: int, key: string):
      ## kvHas(handle, key) -> bool
      try:
        ensureFlatLock()
        var res = false
        acquire(flatLock)
        try:
          res = kvOf(h, "kvHas").hasKey(key)
        finally:
          release(flatLock)
        return toJS(ctx, res)
      except CatchableError as e:
        throwError(ctx, "kvHas: " & e.msg, exception)
        return nil

    registerFn kvDelete(h: int, key: string):
      ## kvDelete(handle, key) -> bool
      try:
        ensureFlatLock()
        var res = false
        acquire(flatLock)
        try:
          res = kvOf(h, "kvDelete").delete(key)
        finally:
          release(flatLock)
        return toJS(ctx, res)
      except CatchableError as e:
        throwError(ctx, "kvDelete: " & e.msg, exception)
        return nil

    registerFn kvLen(h: int):
      ## kvLen(handle) -> int
      try:
        ensureFlatLock()
        var n = 0
        acquire(flatLock)
        try:
          n = kvOf(h, "kvLen").len()
        finally:
          release(flatLock)
        return toJS(ctx, n)
      except CatchableError as e:
        throwError(ctx, "kvLen: " & e.msg, exception)
        return nil

    registerFn kvCheckpoint(h: int):
      ## kvCheckpoint(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          kvOf(h, "kvCheckpoint").checkpoint()
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "kvCheckpoint: " & e.msg, exception)
        return nil

    registerFn kvClose(h: int):
      ## kvClose(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          kvOf(h, "kvClose").close()
          kvReg.del(h)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "kvClose: " & e.msg, exception)
        return nil

    # -- docs -------------------------------------------------------
    registerFn docsOpen(path: string, opts ?: NimValue):
      ## docsOpen(path [, {name}]) -> handle int
      try:
        ensureFlatLock()
        let name = optStr(opts, "name", "documents")
        var box = DocsBox()
        box.s = docstore.openDocumentStore(path, name)
        acquire(flatLock)
        try:
          let id = takeId()
          docsReg[id] = box
          return toJS(ctx, id)
        finally:
          release(flatLock)
      except CatchableError as e:
        throwError(ctx, "docsOpen: " & e.msg, exception)
        return nil

    registerFn docsInsert(h: int, key: string, doc: NimValue):
      ## docsInsert(handle, key, doc) — fails on duplicate keys
      try:
        ensureFlatLock()
        discard reqObject(doc, "docsInsert", "doc")
        acquire(flatLock)
        try:
          docsOf(h, "docsInsert").insert(key, toJsonNode(doc))
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "docsInsert: " & e.msg, exception)
        return nil

    registerFn docsUpsert(h: int, key: string, doc: NimValue):
      ## docsUpsert(handle, key, doc) — insert or replace
      try:
        ensureFlatLock()
        discard reqObject(doc, "docsUpsert", "doc")
        acquire(flatLock)
        try:
          docsOf(h, "docsUpsert").upsert(key, toJsonNode(doc))
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "docsUpsert: " & e.msg, exception)
        return nil

    registerFn docsGet(h: int, key: string):
      ## docsGet(handle, key) -> object | null
      try:
        ensureFlatLock()
        var found: Option[JsonNode]
        acquire(flatLock)
        try:
          found = docsOf(h, "docsGet").get(key)
        finally:
          release(flatLock)
        if found.isSome:
          return returnJson(ctx, found.get(), "docsGet", exception)
        return JSValueMakeNull(ctx)
      except CatchableError as e:
        throwError(ctx, "docsGet: " & e.msg, exception)
        return nil

    registerFn docsHas(h: int, key: string):
      ## docsHas(handle, key) -> bool
      try:
        ensureFlatLock()
        var res = false
        acquire(flatLock)
        try:
          res = docsOf(h, "docsHas").hasKey(key)
        finally:
          release(flatLock)
        return toJS(ctx, res)
      except CatchableError as e:
        throwError(ctx, "docsHas: " & e.msg, exception)
        return nil

    registerFn docsDelete(h: int, key: string):
      ## docsDelete(handle, key) -> bool
      try:
        ensureFlatLock()
        var res = false
        acquire(flatLock)
        try:
          res = docsOf(h, "docsDelete").delete(key)
        finally:
          release(flatLock)
        return toJS(ctx, res)
      except CatchableError as e:
        throwError(ctx, "docsDelete: " & e.msg, exception)
        return nil

    registerFn docsCheckpoint(h: int):
      ## docsCheckpoint(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          docsOf(h, "docsCheckpoint").checkpoint()
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "docsCheckpoint: " & e.msg, exception)
        return nil

    registerFn docsClose(h: int):
      ## docsClose(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          docsOf(h, "docsClose").close()
          docsReg.del(h)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "docsClose: " & e.msg, exception)
        return nil

    # -- rdbms ------------------------------------------------------
    registerFn rdbmsOpen(path: string, opts ?: NimValue):
      ## rdbmsOpen(path [, {memory}]) -> handle int
      try:
        ensureFlatLock()
        let memory = path == "" or path == ":memory:" or
          (opts.kind == nvkObject and optBool(opts, "memory"))
        let s =
          if memory: rdbms.newInMemoryStore()
          else: rdbms.newStore(path, rdbms.smDisk, true)
        acquire(flatLock)
        try:
          let id = takeId()
          rdbmsReg[id] = s
          return toJS(ctx, id)
        finally:
          release(flatLock)
      except CatchableError as e:
        throwError(ctx, "rdbmsOpen: " & e.msg, exception)
        return nil

    registerFn rdbmsCreateTable(h: int, def: NimValue):
      ## rdbmsCreateTable(handle, {name, primaryKey, columns, pkMode?, ifNotExists?})
      try:
        ensureFlatLock()
        let d = reqObject(def, "rdbmsCreateTable", "table definition")
        if not d.obj.hasKey("name") or d.obj["name"].kind != nvkString:
          raise newException(CatchableError,
            "rdbmsCreateTable: definition needs a string \"name\"")
        if not d.obj.hasKey("primaryKey") or
            d.obj["primaryKey"].kind != nvkString:
          raise newException(CatchableError,
            "rdbmsCreateTable: definition needs a string \"primaryKey\"")
        if not d.obj.hasKey("columns") or d.obj["columns"].kind != nvkArray:
          raise newException(CatchableError,
            "rdbmsCreateTable: definition needs a \"columns\" array")
        var cols: seq[rdbms.ColumnDef] = @[]
        for c in d.obj["columns"].arr:
          if c.kind != nvkObject or not c.obj.hasKey("name") or
              c.obj["name"].kind != nvkString or
              not c.obj.hasKey("type") or c.obj["type"].kind != nvkString:
            raise newException(CatchableError,
              "rdbmsCreateTable: every column needs {name, type}")
          let nullable =
            if c.obj.hasKey("nullable"): c.obj["nullable"].kind == nvkBool and
              c.obj["nullable"].b
            else: false
          cols.add(rdbms.newColumn(c.obj["name"].s,
            parseRdbmsType(c.obj["type"].s, "rdbmsCreateTable"), nullable))
        let t = rdbms.newTable(d.obj["name"].s, d.obj["primaryKey"].s,
          cols, parsePkMode(optStr(d, "pkMode", "serial"),
            "rdbmsCreateTable"))
        let ifNotExists =
          d.obj.hasKey("ifNotExists") and
          d.obj["ifNotExists"].kind == nvkBool and d.obj["ifNotExists"].b
        acquire(flatLock)
        try:
          if ifNotExists:
            rdbmsOf(h, "rdbmsCreateTable").createTableIfNotExist(t)
          else:
            rdbmsOf(h, "rdbmsCreateTable").createTable(t)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "rdbmsCreateTable: " & e.msg, exception)
        return nil

    registerFn rdbmsInsert(h: int, table: string, row: NimValue):
      ## rdbmsInsert(handle, table, row) -> pk string (serial tables)
      try:
        ensureFlatLock()
        let r = reqObject(row, "rdbmsInsert", "row")
        var data: rtypes.RowData
        for k, v in r.obj:
          data[k] = nimToValue(v, "rdbmsInsert")
        var pk = ""
        acquire(flatLock)
        try:
          pk = rdbmsOf(h, "rdbmsInsert").insertRow(table, data)
        finally:
          release(flatLock)
        return toJS(ctx, pk)
      except CatchableError as e:
        throwError(ctx, "rdbmsInsert: " & e.msg, exception)
        return nil

    registerFn rdbmsInsertWithPk(h: int, table: string, pk: string,
        row: NimValue):
      ## rdbmsInsertWithPk(handle, table, pk, row)
      try:
        ensureFlatLock()
        let r = reqObject(row, "rdbmsInsertWithPk", "row")
        var data: rtypes.RowData
        for k, v in r.obj:
          data[k] = nimToValue(v, "rdbmsInsertWithPk")
        acquire(flatLock)
        try:
          rdbmsOf(h, "rdbmsInsertWithPk").insertRow(table, pk, data)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "rdbmsInsertWithPk: " & e.msg, exception)
        return nil

    registerFn rdbmsGet(h: int, table: string, pk: string):
      ## rdbmsGet(handle, table, pk) -> row object | null
      try:
        ensureFlatLock()
        var found: Option[rtypes.RowData]
        acquire(flatLock)
        try:
          found = rdbmsOf(h, "rdbmsGet").getRow(table, pk)
        finally:
          release(flatLock)
        if found.isSome:
          return returnJson(ctx, rowToJson(found.get()), "rdbmsGet",
            exception)
        return JSValueMakeNull(ctx)
      except CatchableError as e:
        throwError(ctx, "rdbmsGet: " & e.msg, exception)
        return nil

    registerFn rdbmsDelete(h: int, table: string, pk: string):
      ## rdbmsDelete(handle, table, pk) -> bool
      try:
        ensureFlatLock()
        var res = false
        acquire(flatLock)
        try:
          res = rdbmsOf(h, "rdbmsDelete").deleteRow(table, pk)
        finally:
          release(flatLock)
        return toJS(ctx, res)
      except CatchableError as e:
        throwError(ctx, "rdbmsDelete: " & e.msg, exception)
        return nil

    registerFn rdbmsCheckpoint(h: int):
      ## rdbmsCheckpoint(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          rdbmsOf(h, "rdbmsCheckpoint").checkpoint()
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "rdbmsCheckpoint: " & e.msg, exception)
        return nil

    registerFn rdbmsClose(h: int):
      ## rdbmsClose(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          rdbmsOf(h, "rdbmsClose").close()
          rdbmsReg.del(h)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "rdbmsClose: " & e.msg, exception)
        return nil

    # -- vector -----------------------------------------------------
    registerFn vecOpen(path: string, opts ?: NimValue):
      ## vecOpen(path [, {memory}]) -> handle int
      try:
        ensureFlatLock()
        let memory = path == "" or path == ":memory:" or
          (opts.kind == nvkObject and optBool(opts, "memory"))
        let s =
          if memory: vecstore.newInMemoryVectorStore()
          else: vecstore.newVectorStore(path, vecstore.smDisk, true)
        acquire(flatLock)
        try:
          let id = takeId()
          vecReg[id] = s
          return toJS(ctx, id)
        finally:
          release(flatLock)
      except CatchableError as e:
        throwError(ctx, "vecOpen: " & e.msg, exception)
        return nil

    registerFn vecCreateCollection(h: int, name: string, dimension: int):
      ## vecCreateCollection(handle, name, dimension)
      try:
        ensureFlatLock()
        if dimension <= 0:
          raise newException(CatchableError,
            "vecCreateCollection: dimension must be positive")
        acquire(flatLock)
        try:
          vecOf(h, "vecCreateCollection").createCollection(
            vecstore.newCollection(name, dimension))
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "vecCreateCollection: " & e.msg, exception)
        return nil

    registerFn vecInsert(h: int, collection: string, pk: string,
        vec: NimValue, partition ?: string):
      ## vecInsert(handle, collection, pk, vec [, partition])
      try:
        ensureFlatLock()
        let v = nimToFloat32s(vec, "vecInsert", "vec")
        acquire(flatLock)
        try:
          vecOf(h, "vecInsert").insert(collection, pk, v, partition)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "vecInsert: " & e.msg, exception)
        return nil

    registerFn vecGet(h: int, collection: string, pk: string):
      ## vecGet(handle, collection, pk) -> number[] | null
      try:
        ensureFlatLock()
        var found: Option[seq[float32]]
        acquire(flatLock)
        try:
          found = vecOf(h, "vecGet").get(collection, pk)
        finally:
          release(flatLock)
        if found.isSome:
          var arr = newJArray()
          for x in found.get():
            arr.add(newJFloat(x.float64))
          return returnJson(ctx, arr, "vecGet", exception)
        return JSValueMakeNull(ctx)
      except CatchableError as e:
        throwError(ctx, "vecGet: " & e.msg, exception)
        return nil

    registerFn vecDelete(h: int, collection: string, pk: string):
      ## vecDelete(handle, collection, pk) -> bool
      try:
        ensureFlatLock()
        var res = false
        acquire(flatLock)
        try:
          res = vecOf(h, "vecDelete").delete(collection, pk)
        finally:
          release(flatLock)
        return toJS(ctx, res)
      except CatchableError as e:
        throwError(ctx, "vecDelete: " & e.msg, exception)
        return nil

    registerFn vecNearest(h: int, collection: string, query: NimValue,
        k: int, opts ?: NimValue):
      ## vecNearest(handle, collection, query, k [, {metric, partition}])
      try:
        ensureFlatLock()
        if k <= 0:
          raise newException(CatchableError,
            "vecNearest: k must be positive")
        let q = nimToFloat32s(query, "vecNearest", "query")
        let metric = parseMetric(optStr(opts, "metric", "cosine"))
        let partition = optStr(opts, "partition", "")
        var hits: seq[(string, float32)]
        acquire(flatLock)
        try:
          hits = vecOf(h, "vecNearest").nearest(collection, q, k, metric,
            partition)
        finally:
          release(flatLock)
        var arr = newJArray()
        for (pk, score) in hits:
          arr.add(%*{"pk": pk, "score": score.float64})
        return returnJson(ctx, arr, "vecNearest", exception)
      except CatchableError as e:
        throwError(ctx, "vecNearest: " & e.msg, exception)
        return nil

    registerFn vecCheckpoint(h: int):
      ## vecCheckpoint(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          vecOf(h, "vecCheckpoint").checkpoint()
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "vecCheckpoint: " & e.msg, exception)
        return nil

    registerFn vecClose(h: int):
      ## vecClose(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          vecOf(h, "vecClose").close()
          vecReg.del(h)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "vecClose: " & e.msg, exception)
        return nil

    # -- columnar ---------------------------------------------------
    registerFn colOpen(path: string):
      ## colOpen(path) -> handle int
      try:
        ensureFlatLock()
        var box = ColBox()
        box.s = colstore.openColumnarStore(path)
        acquire(flatLock)
        try:
          let id = takeId()
          colReg[id] = box
          return toJS(ctx, id)
        finally:
          release(flatLock)
      except CatchableError as e:
        throwError(ctx, "colOpen: " & e.msg, exception)
        return nil

    registerFn colCreateTable(h: int, schema: NimValue):
      ## colCreateTable(handle, {name, primaryKey, columns})
      try:
        ensureFlatLock()
        let d = reqObject(schema, "colCreateTable", "schema")
        if not d.obj.hasKey("name") or d.obj["name"].kind != nvkString:
          raise newException(CatchableError,
            "colCreateTable: schema needs a string \"name\"")
        if not d.obj.hasKey("columns") or d.obj["columns"].kind != nvkArray:
          raise newException(CatchableError,
            "colCreateTable: schema needs a \"columns\" array")
        var cols: seq[colstore.ColumnSchema] = @[]
        for c in d.obj["columns"].arr:
          if c.kind != nvkObject or not c.obj.hasKey("name") or
              c.obj["name"].kind != nvkString or
              not c.obj.hasKey("type") or c.obj["type"].kind != nvkString:
            raise newException(CatchableError,
              "colCreateTable: every column needs {name, type}")
          let nullable =
            if c.obj.hasKey("nullable"): c.obj["nullable"].kind == nvkBool and
              c.obj["nullable"].b
            else: false
          cols.add(colstore.ColumnSchema(
            name: c.obj["name"].s,
            kind: parseColType(c.obj["type"].s, "colCreateTable"),
            nullable: nullable, codec: colstore.ccNone))
        let pk =
          if d.obj.hasKey("primaryKey") and
              d.obj["primaryKey"].kind == nvkString: d.obj["primaryKey"].s
          else: ""
        acquire(flatLock)
        try:
          colOf(h, "colCreateTable").createTable(colstore.TableSchema(
            name: d.obj["name"].s, primaryKey: pk, columns: cols,
            rowCount: 0))
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "colCreateTable: " & e.msg, exception)
        return nil

    registerFn colInsertBatch(h: int, table: string, rows: NimValue):
      ## colInsertBatch(handle, table, rows)
      try:
        ensureFlatLock()
        var batch: seq[JsonNode] = @[]
        for r in reqArray(rows, "colInsertBatch", "rows"):
          if r.kind != nvkObject:
            raise newException(CatchableError,
              "colInsertBatch: every row must be an object")
          batch.add(toJsonNode(r))
        acquire(flatLock)
        try:
          colOf(h, "colInsertBatch").insertBatch(table, batch)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "colInsertBatch: " & e.msg, exception)
        return nil

    registerFn colScan(h: int, table: string, columns: NimValue,
        opts ?: NimValue):
      ## colScan(handle, table, columns [, {filters, limit}])
      try:
        ensureFlatLock()
        let cols = nimToStrings(columns, "colScan", "columns")
        var filters: seq[colstore.Filter] = @[]
        if opts.kind == nvkObject and opts.obj.hasKey("filters"):
          let fl = opts.obj["filters"]
          if fl.kind != nvkArray:
            raise newException(CatchableError,
              "colScan: \"filters\" must be an array")
          for f in fl.arr:
            if f.kind != nvkObject or not f.obj.hasKey("column") or
                f.obj["column"].kind != nvkString or
                not f.obj.hasKey("op") or f.obj["op"].kind != nvkString or
                not f.obj.hasKey("value"):
              raise newException(CatchableError,
                "colScan: every filter needs {column, op, value}")
            var flt = colstore.Filter(
              column: f.obj["column"].s,
              op: parseFilterOp(f.obj["op"].s, "colScan"),
              value: toJsonNode(f.obj["value"]))
            if f.obj.hasKey("values"):
              for w in reqArray(f.obj["values"], "colScan",
                  "\"values\""):
                flt.values.add(toJsonNode(w))
            filters.add(flt)
        let limit = optInt(opts, "limit", 0)
        var rows: seq[JsonNode]
        acquire(flatLock)
        try:
          rows = colOf(h, "colScan").scan(table, cols, filters, limit)
        finally:
          release(flatLock)
        var arr = newJArray()
        for r in rows:
          arr.add(r)
        return returnJson(ctx, arr, "colScan", exception)
      except CatchableError as e:
        throwError(ctx, "colScan: " & e.msg, exception)
        return nil

    registerFn colAggregate(h: int, table: string, specs: NimValue,
        opts ?: NimValue):
      ## colAggregate(handle, table, specs [, {filters}])
      try:
        ensureFlatLock()
        var aggs: seq[colstore.AggregateSpec] = @[]
        for s in reqArray(specs, "colAggregate", "specs"):
          if s.kind != nvkObject or not s.obj.hasKey("kind") or
              s.obj["kind"].kind != nvkString or
              not s.obj.hasKey("alias") or s.obj["alias"].kind != nvkString:
            raise newException(CatchableError,
              "colAggregate: every spec needs {kind, alias}")
          let col =
            if s.obj.hasKey("column") and s.obj["column"].kind == nvkString:
              s.obj["column"].s
            else: ""
          aggs.add(colstore.AggregateSpec(column: col,
            kind: parseAggKind(s.obj["kind"].s, "colAggregate"),
            alias: s.obj["alias"].s))
        var filters: seq[colstore.Filter] = @[]
        if opts.kind == nvkObject and opts.obj.hasKey("filters"):
          for f in reqArray(opts.obj["filters"], "colAggregate",
              "\"filters\""):
            if f.kind != nvkObject or not f.obj.hasKey("column") or
                f.obj["column"].kind != nvkString or
                not f.obj.hasKey("op") or f.obj["op"].kind != nvkString or
                not f.obj.hasKey("value"):
              raise newException(CatchableError,
                "colAggregate: every filter needs {column, op, value}")
            filters.add(colstore.Filter(
              column: f.obj["column"].s,
              op: parseFilterOp(f.obj["op"].s, "colAggregate"),
              value: toJsonNode(f.obj["value"])))
        var res: JsonNode
        acquire(flatLock)
        try:
          res = colOf(h, "colAggregate").aggregate(table, aggs, filters)
        finally:
          release(flatLock)
        return returnJson(ctx, res, "colAggregate", exception)
      except CatchableError as e:
        throwError(ctx, "colAggregate: " & e.msg, exception)
        return nil

    registerFn colCheckpoint(h: int):
      ## colCheckpoint(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          colOf(h, "colCheckpoint").checkpoint()
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "colCheckpoint: " & e.msg, exception)
        return nil

    registerFn colClose(h: int):
      ## colClose(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          colOf(h, "colClose").close()
          colReg.del(h)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "colClose: " & e.msg, exception)
        return nil

    # -- graph ------------------------------------------------------
    registerFn graphOpen(path: string):
      ## graphOpen(path) -> handle int
      try:
        ensureFlatLock()
        let s = graphstore.openGraphStore(path)
        acquire(flatLock)
        try:
          let id = takeId()
          graphReg[id] = s
          return toJS(ctx, id)
        finally:
          release(flatLock)
      except CatchableError as e:
        throwError(ctx, "graphOpen: " & e.msg, exception)
        return nil

    registerFn graphNode(h: int, labels: NimValue, props ?: NimValue):
      ## graphNode(handle, labels [, props]) -> node id int
      try:
        ensureFlatLock()
        let lbs = nimToStrings(labels, "graphNode", "labels")
        let pr =
          if props.kind == nvkObject: toJsonNode(props)
          else: newJObject()
        var id: uint64
        acquire(flatLock)
        try:
          var tx = graphOf(h, "graphNode").beginTx()
          id = graphstore.createNode(tx, lbs, pr)
          graphstore.commit(tx)
        finally:
          release(flatLock)
        return toJS(ctx, int64(id))
      except CatchableError as e:
        throwError(ctx, "graphNode: " & e.msg, exception)
        return nil

    registerFn graphLink(h: int, fromId: int, toId: int, relType: string,
        props ?: NimValue):
      ## graphLink(handle, fromId, toId, type [, props]) -> rel id int
      try:
        ensureFlatLock()
        let pr =
          if props.kind == nvkObject: toJsonNode(props)
          else: newJObject()
        var id: uint64
        acquire(flatLock)
        try:
          var tx = graphOf(h, "graphLink").beginTx()
          id = graphstore.createRelationship(tx, uint64(fromId),
            uint64(toId), relType, pr)
          graphstore.commit(tx)
        finally:
          release(flatLock)
        return toJS(ctx, int64(id))
      except CatchableError as e:
        throwError(ctx, "graphLink: " & e.msg, exception)
        return nil

    registerFn graphGetNode(h: int, id: int):
      ## graphGetNode(handle, id) -> {id, labels, props} | null
      try:
        ensureFlatLock()
        var node: graphstore.GraphNode
        var ok = false
        acquire(flatLock)
        try:
          ok = graphOf(h, "graphGetNode").getNode(uint64(id), node)
        finally:
          release(flatLock)
        if ok:
          return returnJson(ctx, nodeToJson(node), "graphGetNode",
            exception)
        return JSValueMakeNull(ctx)
      except CatchableError as e:
        throwError(ctx, "graphGetNode: " & e.msg, exception)
        return nil

    registerFn graphNeighbors(h: int, id: int, relType ?: string):
      ## graphNeighbors(handle, id [, type]) -> int[]
      try:
        ensureFlatLock()
        var ids: seq[uint64]
        acquire(flatLock)
        try:
          ids = graphOf(h, "graphNeighbors").neighbors(uint64(id), relType)
        finally:
          release(flatLock)
        var arr = newJArray()
        for n in ids:
          arr.add(newJInt(int64(n)))
        return returnJson(ctx, arr, "graphNeighbors", exception)
      except CatchableError as e:
        throwError(ctx, "graphNeighbors: " & e.msg, exception)
        return nil

    registerFn graphOutgoing(h: int, id: int, relType ?: string):
      ## graphOutgoing(handle, id [, type]) -> [{id, fromId, toId, type, props}]
      try:
        ensureFlatLock()
        var rels: seq[graphstore.Relationship]
        acquire(flatLock)
        try:
          rels = graphOf(h, "graphOutgoing").outgoing(uint64(id), relType)
        finally:
          release(flatLock)
        var arr = newJArray()
        for r in rels:
          arr.add(relToJson(r))
        return returnJson(ctx, arr, "graphOutgoing", exception)
      except CatchableError as e:
        throwError(ctx, "graphOutgoing: " & e.msg, exception)
        return nil

    registerFn graphFindByLabel(h: int, label: string):
      ## graphFindByLabel(handle, label) -> [{id, labels, props}]
      try:
        ensureFlatLock()
        var nodes: seq[graphstore.GraphNode]
        acquire(flatLock)
        try:
          nodes = graphOf(h, "graphFindByLabel").findNodesByLabel(label)
        finally:
          release(flatLock)
        var arr = newJArray()
        for n in nodes:
          arr.add(nodeToJson(n))
        return returnJson(ctx, arr, "graphFindByLabel", exception)
      except CatchableError as e:
        throwError(ctx, "graphFindByLabel: " & e.msg, exception)
        return nil

    registerFn graphBfs(h: int, start: int, maxDepth: int,
        relType ?: string):
      ## graphBfs(handle, start, maxDepth [, type]) -> int[]
      try:
        ensureFlatLock()
        var ids: seq[uint64]
        acquire(flatLock)
        try:
          ids = graphOf(h, "graphBfs").traverseBfs(uint64(start), maxDepth,
            relType)
        finally:
          release(flatLock)
        var arr = newJArray()
        for n in ids:
          arr.add(newJInt(int64(n)))
        return returnJson(ctx, arr, "graphBfs", exception)
      except CatchableError as e:
        throwError(ctx, "graphBfs: " & e.msg, exception)
        return nil

    registerFn graphClose(h: int):
      ## graphClose(handle)
      try:
        ensureFlatLock()
        acquire(flatLock)
        try:
          graphstore.closeGraphStore(graphOf(h, "graphClose"))
          graphReg.del(h)
        finally:
          release(flatLock)
        return JSValueMakeUndefined(ctx)
      except CatchableError as e:
        throwError(ctx, "graphClose: " & e.msg, exception)
        return nil
