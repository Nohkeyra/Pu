/**
 * Google Maps links for the Visit section.
 *
 * The embed URL is loaded in an iframe, so its origin must be listed in the
 * server's CSP frame-src (server/contentSecurityPolicy.ts). Without it the
 * browser falls back to default-src 'self' and shows "This content is
 * blocked". server/contentSecurityPolicy.test.ts fails if the two drift apart.
 *
 * www.google.com is used directly: maps.google.com only redirects there, and
 * every hop of an iframe redirect has to pass frame-src.
 */
export const MAPS_DIRECTIONS_URL = 'https://maps.app.goo.gl/F1aswiA657kzhf298';

export const MAPS_EMBED_URL =
  'https://www.google.com/maps?q=Unit%203,%20Level%20B3,%20Restoran%20Wawasan%20Pak%20Usop,%20Menara%20PjH,%20Jalan%20P2a,%20Presint%202,%2062100%20Putrajaya&t=&z=16&ie=UTF8&iwloc=&output=embed';
