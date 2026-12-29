const { withEntitlementsPlist } = require('expo/config-plugins');

/** Apple signs push only for a paid team, and refuses the whole install when an app asks for it without one.
 *  expo-notifications asks; alerts the phone raises by itself need no entitlement. */
module.exports = (config) => withEntitlementsPlist(config, (asked) => {
  delete asked.modResults['aps-environment'];

  return asked;
});
