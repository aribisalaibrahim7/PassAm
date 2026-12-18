import type { SupabaseClient } from "@supabase/supabase-js";

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

/**
 * In-memory no-op Supabase client used when NEXT_PUBLIC_SUPABASE_URL /
 * NEXT_PUBLIC_SUPABASE_ANON_KEY are not configured in the environment.
 * Allows Demo Mode, offline features, and UI routes to boot without crashing.
 */
export function createMockSupabaseClient(): SupabaseClient {
  const makeQueryBuilder = (isSingle = false): unknown => {
    const result = {
      data: isSingle ? null : [],
      error: null,
      count: 0,
    };

    const handler: ProxyHandler<Record<string, unknown>> = {
      get(_target, prop) {
        if (prop === "then") {
          return (
            onFulfilled?: (value: typeof result) => unknown,
            onRejected?: (reason: unknown) => unknown
          ) => Promise.resolve(result).then(onFulfilled, onRejected);
        }
        if (prop === "single" || prop === "maybeSingle") {
          return () => makeQueryBuilder(true);
        }
        return () => makeQueryBuilder(isSingle);
      },
    };

    return new Proxy({}, handler);
  };

  const notConfiguredError = {
    message:
      "Supabase is not configured. Use Demo Portal or set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.",
    code: "supabase_not_configured",
  };

  const mockClient = {
    from: () => makeQueryBuilder(false),
    rpc: async () => ({ data: null, error: null }),
    auth: {
      getUser: async () => ({ data: { user: null }, error: null }),
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: async () => ({
        data: { user: null, session: null },
        error: notConfiguredError,
      }),
      signUp: async () => ({
        data: { user: null, session: null },
        error: notConfiguredError,
      }),
      signOut: async () => ({ error: null }),
      resetPasswordForEmail: async () => ({
        data: {},
        error: notConfiguredError,
      }),
      resend: async () => ({ data: {}, error: notConfiguredError }),
      updateUser: async () => ({ data: { user: null }, error: null }),
      exchangeCodeForSession: async () => ({
        data: { user: null, session: null },
        error: notConfiguredError,
      }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => {} } },
      }),
    },
  };

  return mockClient as unknown as SupabaseClient;
}
