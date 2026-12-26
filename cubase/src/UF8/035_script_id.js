// Which build of this script Cubase is running: tools/install_scripts.py writes a fingerprint
// of the installed text here, and the script tells the bridge (7E) when it loads and when the
// bridge says hello, so the app can ask for Reload Scripts when Cubase still runs an older one.
var SCRIPT_ID = 'dev'
