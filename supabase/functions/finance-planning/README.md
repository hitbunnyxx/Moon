# Finance planning Edge Function

This function is the only DeepSeek boundary for Moon AI v0.1. It reads `DEEPSEEK_API_KEY` from Supabase secrets, sends only the current Finance month plus the last eight session turns, validates the model JSON, and returns a bounded proposal. It never connects to the database and never executes an action.

Deploy from the repository root:

```sh
supabase functions deploy finance-planning
```

The default Supabase JWT verification must remain enabled. The Android client uses the existing anonymous authenticated session when invoking the function.
