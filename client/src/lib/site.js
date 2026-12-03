// Public site settings + integration keys, loaded once and shared (header, captcha, analytics).
// integrations = { captchaSiteKey, firebase } come from the server's environment variables.
import { settingsApi } from '../api';

let cache = null;
export function getSite() {
  if (!cache) {
    cache = settingsApi.public().catch(() => ({ settings: {}, integrations: {} }));
  }
  return cache;
}
