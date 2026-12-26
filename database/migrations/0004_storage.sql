-- Storage buckets. production-models is private: files are handed out as short-lived
-- signed links by the server after an administrator check.
do $$ begin
  if to_regclass('storage.buckets') is null then
    raise notice 'No storage schema here (plain PostgreSQL). Skipping buckets.';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
    ('production-models', 'production-models', false, 52428800, array['model/stl', 'model/gltf-binary', 'application/octet-stream']),
    ('product-images', 'product-images', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/avif'])
  on conflict (id) do nothing;
end $$;
-- No storage policies are added on purpose: uploads use the service role only.
