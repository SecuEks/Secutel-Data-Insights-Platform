const isNode = typeof window === "undefined";

const isClearAccessTokenRequested = () =>
  !isNode &&
  new URLSearchParams(window.location.search).get("clear_access_token") ===
    "true";

const clearStoredAccessToken = () => {
  window.localStorage.removeItem("sdip_access_token");
  window.localStorage.removeItem("sdip_user");
};

const getAppParams = () => {
  if (isClearAccessTokenRequested()) {
    clearStoredAccessToken();
  }

  return {
    token: isNode
      ? null
      : window.localStorage.getItem("sdip_access_token"),

    // These are retained temporarily because other parts of the
    // exported frontend may still reference appParams.
    appId: import.meta.env.VITE_BASE44_APP_ID || null,
    functionsVersion:
      import.meta.env.VITE_BASE44_FUNCTIONS_VERSION || null,
    appBaseUrl: import.meta.env.VITE_BASE44_APP_BASE_URL || null,
  };
};

export const appParams = {
  ...getAppParams(),
};