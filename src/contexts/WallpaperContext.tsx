/**
 * WallpaperContext — global wallpaper state for all three screens.
 * Loads settings from Supabase on mount; exposes setters so WallpaperSettings
 * page can push changes that are applied instantly everywhere without reload.
 */
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { supabase } from '@/db/supabase';

export type ScreenKey = 'login' | 'home' | 'dashboard';

export interface WallpaperSetting {
  screen_key: ScreenKey;
  image_url: string | null;
  opacity: number;       // 10–100
  dark_overlay: boolean;
}

type WallpaperState = Record<ScreenKey, WallpaperSetting>;

const DEFAULT_SETTINGS: WallpaperState = {
  login:     { screen_key: 'login',     image_url: null, opacity: 100, dark_overlay: false },
  home:      { screen_key: 'home',      image_url: null, opacity: 100, dark_overlay: false },
  dashboard: { screen_key: 'dashboard', image_url: null, opacity: 100, dark_overlay: false },
};

interface WallpaperContextValue {
  settings: WallpaperState;
  loading: boolean;
  /** Call after saving to DB to push change live immediately */
  updateSetting: (key: ScreenKey, patch: Partial<WallpaperSetting>) => void;
  /** Reload all settings from DB */
  reload: () => void;
}

const WallpaperContext = createContext<WallpaperContextValue>({
  settings: DEFAULT_SETTINGS,
  loading: false,
  updateSetting: () => {},
  reload: () => {},
});

export function WallpaperProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<WallpaperState>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);

  const loadSettings = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('wallpaper_settings')
      .select('screen_key, image_url, opacity, dark_overlay');

    if (data && data.length > 0) {
      const updated = { ...DEFAULT_SETTINGS };
      for (const row of data) {
        const k = row.screen_key as ScreenKey;
        if (k in updated) {
          updated[k] = {
            screen_key: k,
            image_url: row.image_url ?? null,
            opacity: row.opacity ?? 100,
            dark_overlay: row.dark_overlay ?? false,
          };
        }
      }
      setSettings(updated);
    }
    setLoading(false);
  };

  useEffect(() => { loadSettings(); }, []);

  const updateSetting = (key: ScreenKey, patch: Partial<WallpaperSetting>) => {
    setSettings(prev => ({
      ...prev,
      [key]: { ...prev[key], ...patch },
    }));
  };

  return (
    <WallpaperContext.Provider value={{ settings, loading, updateSetting, reload: loadSettings }}>
      {children}
    </WallpaperContext.Provider>
  );
}

export function useWallpaper() {
  return useContext(WallpaperContext);
}

/**
 * Returns inline style + overlay JSX for a given screen.
 * Usage: const { bgStyle, OverlayEl } = useWallpaperStyle('dashboard');
 */
export function useWallpaperStyle(key: ScreenKey) {
  const { settings } = useWallpaper();
  const s = settings[key];

  const bgStyle: React.CSSProperties = s.image_url
    ? {
        backgroundImage: `url(${s.image_url})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }
    : {};

  const overlayOpacity = s.image_url ? (1 - s.opacity / 100) + (s.dark_overlay ? 0.35 : 0) : 0;
  const clampedOverlay = Math.min(overlayOpacity, 0.85);

  return { bgStyle, hasWallpaper: !!s.image_url, overlayOpacity: clampedOverlay, setting: s };
}
