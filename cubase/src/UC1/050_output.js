// ------------------------------------------------------------ output + resync

var cache = {}, cacheKeys = []
function remember(key, msg) {
    if (!(key in cache)) cacheKeys.push(key)
    cache[key] = msg
}
function send(activeDevice, key, msg) {
    var s = msg.join(',')
    if (cache[key] && cache[key].join(',') === s) return
    remember(key, msg)
    midiOutput.sendMidi(activeDevice, msg)
}
function sysex(cmd, data) {
    var m = [0xF0, 0x7D, 0x55, DEV, cmd]
    for (var i = 0; i < data.length; i++) m.push(data[i] & 0x7F)
    m.push(0xF7)
    return m
}
function ascii(text, max) {
    var out = [], s = text ? String(text) : ''
    for (var i = 0; i < s.length && out.length < max; i++) {
        var c = s.charCodeAt(i)
        out.push(c >= 32 && c < 127 ? c : 63)
    }
    return out
}
function now() { return new Date().getTime() }

