import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,

  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),

  {
    rules: {
      /**
       * Downgraded to a warning, deliberately.
       *
       * The rule flags any setState reachable from a function an effect calls.
       * Every screen here loads through the same shape:
       *
       *   const load = useCallback(async () => {
       *     try { ...await api.get(...) } finally { setLoading(false) }
       *   }, [deps]);
       *   useEffect(() => { load(); }, [load]);
       *
       * Those setState calls all run *after* an await, so there is no cascading
       * render - but the rule cannot see through the async boundary and reports
       * the call site anyway. The genuine cases the rule is aimed at (setting
       * state synchronously in an effect body to derive it from props) have been
       * removed: the "refreshing" spinner is now set in the click handler that
       * triggers it, not inside the loader.
       *
       * Left as a warning rather than off so a real instance is still visible.
       */
      "react-hooks/set-state-in-effect": "warn",

      /**
       * next/image is not usable for most images in this app. The portal renders
       * operator-supplied photo URLs from arbitrary hosts, and the frontend is a
       * static export (`output: 'export'`), where the image optimiser does not
       * run - next/image would need `unoptimized` on every instance, which is
       * just `<img>` with extra indirection.
       */
      "@next/next/no-img-element": "off",
    },
  },
]);

export default eslintConfig;
