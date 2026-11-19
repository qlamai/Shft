const { AndroidConfig, createRunOncePlugin, withStringsXml } = require('@expo/config-plugins');

/**
 * Expo Config Plugin to customize Android Image Cropper action label.
 * Sets <string name="crop_image_menu_crop">Save</string> in Android strings.xml
 * so the crop confirmation button displays "Save" instead of "Crop".
 */
const withCropSaveLabel = (config) => {
  return withStringsXml(config, (modConfig) => {
    modConfig.modResults = AndroidConfig.Strings.setStringItem(
      [
        {
          $: { name: 'crop_image_menu_crop' },
          _: 'Save',
        },
      ],
      modConfig.modResults
    );
    return modConfig;
  });
};

module.exports = createRunOncePlugin(withCropSaveLabel, 'withCropSaveLabel');
