
-- wallpaper_settings: one row per screen_key
CREATE TABLE wallpaper_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  screen_key text NOT NULL UNIQUE, -- 'login' | 'home' | 'dashboard'
  image_url text,
  opacity integer NOT NULL DEFAULT 100 CHECK (opacity >= 10 AND opacity <= 100),
  dark_overlay boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id)
);

-- Insert default rows for all three screens
INSERT INTO wallpaper_settings (screen_key) VALUES ('login'), ('home'), ('dashboard');

-- Enable RLS
ALTER TABLE wallpaper_settings ENABLE ROW LEVEL SECURITY;

-- Anyone can read wallpaper settings (needed for login page before auth)
CREATE POLICY "wallpaper_read_all" ON wallpaper_settings
  FOR SELECT USING (true);

-- Only admins can update
CREATE FUNCTION can_manage_wallpaper()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE POLICY "wallpaper_admin_update" ON wallpaper_settings
  FOR UPDATE USING (can_manage_wallpaper());
