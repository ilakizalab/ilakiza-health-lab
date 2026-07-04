
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lab-assets',
  'lab-assets',
  true,
  5242880,
  ARRAY['image/jpeg','image/png','image/gif','image/webp','image/avif','image/svg+xml']
);

CREATE POLICY "Public read access for lab assets" ON storage.objects
  FOR SELECT TO public USING (bucket_id = 'lab-assets');

CREATE POLICY "Authenticated users can upload lab assets" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'lab-assets');

CREATE POLICY "Authenticated users can update lab assets" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'lab-assets');
