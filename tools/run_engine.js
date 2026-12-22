// Used by tools/build_library.py: node run_engine.js <engine source> synth|insert
// stdin: [{cid, name, params}]  stdout: {cid: AutoDefaults.<mode>(plug-in)}
var fs = require('fs')
var E = new Function(fs.readFileSync(process.argv[2], 'utf8'))()
var mode = process.argv[3], out = {}
JSON.parse(fs.readFileSync(0, 'utf8')).forEach(function (ins) { out[ins.cid] = E[mode](ins) })
process.stdout.write(JSON.stringify(out))
