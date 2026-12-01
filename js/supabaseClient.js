(function () {
  const cfg = window.VENTACIEN_CONFIG || {};
  const configured =
    cfg.SUPABASE_URL &&
    cfg.SUPABASE_ANON_KEY &&
    !cfg.SUPABASE_URL.includes("TU-PROYECTO") &&
    !cfg.SUPABASE_ANON_KEY.includes("TU_ANON");

  if (!configured) {
    console.error("[VentaCien] Falta configurar js/config.js con la URL y la anon key de Supabase.");
    window.sb = null;
    window.SB_CONFIGURED = false;
    return;
  }

  window.sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false
    }
  });
  window.SB_CONFIGURED = true;
})();