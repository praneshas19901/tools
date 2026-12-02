-- ZeroVault Project Tracker V2: one encrypted workspace and wrapped DEK per Neon Auth user.
-- Run after enabling Neon Auth and the Neon Data API on the target branch/database.

do $$
begin
    if to_regprocedure('auth.user_id()') is null then
        raise exception 'Neon Data API auth helpers are missing. Enable the Data API for this branch, configured to use Neon Auth.';
    end if;
end
$$;

create table if not exists public.project_workspaces_e2ee (
    user_id text primary key default (auth.user_id()),
    encrypted_workspace jsonb not null check (
        jsonb_typeof(encrypted_workspace) = 'object'
        and encrypted_workspace ?& array['format_version','algorithm','nonce','ciphertext','record_id','collection','schema_version']
        and encrypted_workspace->>'format_version' = '1'
        and encrypted_workspace->>'algorithm' = 'AES-256-GCM'
        and encrypted_workspace->>'record_id' = 'workspace'
        and encrypted_workspace->>'collection' = 'projects'
        and jsonb_typeof(encrypted_workspace->'nonce') = 'string'
        and encrypted_workspace->>'nonce' ~ '^[A-Za-z0-9+/]{16}$'
        and jsonb_typeof(encrypted_workspace->'ciphertext') = 'string'
        and length(encrypted_workspace->>'ciphertext') <= 5333400
    ),
    key_vault jsonb not null check (
        jsonb_typeof(key_vault) = 'object'
        and key_vault ?& array['format_version','wrapping_algorithm','kdf_algorithm','kdf_salt','kdf_parameters','wrap_nonce','wrapped_dek','vault_version']
        and key_vault->>'format_version' = '1'
        and key_vault->>'kdf_algorithm' = 'Argon2id'
        and key_vault->>'wrapping_algorithm' = 'AES-256-GCM'
        and jsonb_typeof(key_vault->'kdf_parameters') = 'object'
        and key_vault->'kdf_parameters' @> '{"memorySize":65536,"iterations":3,"parallelism":1,"hashLength":32}'::jsonb
        and jsonb_typeof(key_vault->'kdf_salt') = 'string'
        and key_vault->>'kdf_salt' ~ '^[A-Za-z0-9+/]{22}==$'
        and jsonb_typeof(key_vault->'wrap_nonce') = 'string'
        and key_vault->>'wrap_nonce' ~ '^[A-Za-z0-9+/]{16}$'
        and jsonb_typeof(key_vault->'wrapped_dek') = 'string'
        and key_vault->>'wrapped_dek' ~ '^[A-Za-z0-9+/]{64}$'
    ),
    workspace_version integer not null default 1 check (workspace_version > 0),
    updated_at timestamptz not null default now(),
    check (pg_column_size(encrypted_workspace) <= 6000000),
    check (pg_column_size(key_vault) <= 8192)
);

alter table public.project_workspaces_e2ee enable row level security;
alter table public.project_workspaces_e2ee force row level security;
drop policy if exists project_workspaces_e2ee_owner_policy on public.project_workspaces_e2ee;
create policy project_workspaces_e2ee_owner_policy
    on public.project_workspaces_e2ee
    for all
    to authenticated
    using ((select auth.user_id()) = user_id)
    with check ((select auth.user_id()) = user_id);

grant usage on schema public to authenticated;
grant select, insert, update on public.project_workspaces_e2ee to authenticated;
