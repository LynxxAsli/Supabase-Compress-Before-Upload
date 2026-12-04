## What and why

<!-- A short description of the change and the problem it solves. Link the issue: "Closes #123" -->

## Checklist

- [ ] `npm run build` and `npm test` pass
- [ ] If I changed the shrinking rules: a file is still never made bigger, and the browser library and the CLI still agree
- [ ] If I changed the SQL: it's safe to run twice, and I regenerated `supabase/storage-setup.sql` / `storage-usage.sql`
- [ ] No secrets (secret keys, passwords, tokens) and no personal files anywhere in the diff
