const { withSettingsGradle } = require('expo/config-plugins');
module.exports = (config) =>
  withSettingsGradle(config, (mod) => {
    const name = "include ':gymtrackWear'";
    if (!mod.modResults.contents.includes(name)) {
      mod.modResults.contents +=
        '\n' +
        name +
        "\nproject(':gymtrackWear').projectDir = new File(rootDir, '../wear')\n";
    }
    return mod;
  });
