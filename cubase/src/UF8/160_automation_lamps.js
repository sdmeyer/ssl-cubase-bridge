// ---- automation OFF: Read and Write off for the selected track

onKey[KEY_AUTO_OFF] = function (activeDevice) {
    if (!ensureDirectAccess() || !gMapping) return
    var base = da.getBaseObjectID(gMapping), n = da.getNumberOfParameters(gMapping, base)
    for (var i = 0; i < n; i++) {
        var tag = da.getParameterTagByIndex(gMapping, base, i)
        if (/^(read|write) automation$/i.test(String(da.getParameterTitle(gMapping, base, tag, 64))))
            setParam(base, tag, 0)
    }
}

// ---- keep lamps and the effects view in step with Cubase

function wireDirectAccess() {
    var lastRefresh = 0
    da.mOnParameterChange = function (activeDevice, am, objID, tag) {
        gMapping = am
        learnTouched(objID, tag)
        if (pendingFollow) followSelection(activeDevice)
        if (pendingSynth) synthRefresh(activeDevice)
        if (tag === PluginRoles.TAG_SLOT_EDIT && followSel && getParam(objID, tag) > 0.5 &&
            !(openSlot && openSlot.slotObj === objID)) {    // a window opened with the mouse: follow it too
            var list = slotList()
            for (var k = 0; k < list.length; k++)
                if (list[k].slotObj === objID) { focusInsert(activeDevice, list[k], true); break }
        }
        if (fxView && objID === fxView.obj) {
            for (var i = 0; i < 8; i++) {
                if (fxView.pots[i] && fxView.pots[i].param.tag === tag) paintFxPot(activeDevice, i)
                if (fxView.synth && fxView.faders && fxView.faders[i] && fxView.faders[i].param.tag === tag) paintFxFader(activeDevice, i)
                if (fxView.synth && fxView.keys && fxView.keys[i] && fxView.keys[i].param.tag === tag) paintSynthKey(activeDevice, i)
            }
        } else if (pluginMode && (tag === PluginRoles.TAG_SLOT_BYPASS || tag === PluginRoles.TAG_SLOT_TYPE)) {
            paintSlots(activeDevice)
        }
        if (openSlot && objID === openSlot.slotObj && tag === PluginRoles.TAG_SLOT_EDIT &&
            getParam(objID, tag) < 0.5) {                  // window closed with the mouse
            if (fxView && fxView.obj === openSlot.obj) closeFx(activeDevice)
            openSlot = null
            followSlot = 0                                 // closed by hand: stop following
            updateColours(activeDevice)
        }
    }
    da.mOnObjectChange = function (activeDevice, am, objID) {
        gMapping = am
        if (pendingFollow) followSelection(activeDevice)
        if (pendingSynth) synthRefresh(activeDevice)
        var t = new Date().getTime()
        if (t - lastRefresh < 300) return
        lastRefresh = t
        if (pluginMode) paintSlots(activeDevice)
    }
    da.mOnObjectWillBeRemoved = function (activeDevice, am, objID) {
        if (fxView && fxView.obj === objID) closeFx(activeDevice)
        for (var ck in synthCache) if (parseInt(ck, 10) === objID) delete synthCache[ck]
        for (var fk in fitCache) if (parseInt(fk, 10) === objID) delete fitCache[fk]
        if (synthView && synthView.inst.obj === objID) synthView = null
        if (openSlot && (openSlot.obj === objID || openSlot.slotObj === objID)) openSlot = null
    }
}

