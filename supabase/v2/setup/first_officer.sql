-- Makes one account a super admin. Run by hand in the Supabase SQL Editor, after that person has
-- signed in to NADI once. Replace the email, and do not save the real one in this file.
-- Other roles: 'bencana_officer' (floods, help, aid) and 'infra_officer' (complaints, dialect).
-- To remove a role: set raw_app_meta_data = raw_app_meta_data - 'role'
update auth.users
set raw_app_meta_data = raw_app_meta_data || '{"role": "super_admin"}'
where email = 'nama@contoh.com'
returning id, raw_app_meta_data ->> 'role' as role;
