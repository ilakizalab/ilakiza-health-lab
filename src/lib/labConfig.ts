/** Centralized ILAKIZA Lab configuration — update logo URL here once */
export const LAB_CONFIG = {
  name: 'ILAKIZA HEALTH DIAGNOSTIC LABORATORY',
  shortName: 'ILAKIZA HEALTH LAB',
  motto: 'WE CARE ABOUT YOUR HEALTH',
  email: 'ilakizahealthlaboratory@gmail.com',
  phone: '0743407047 / 0627252995',

  // ── Logo & stamp ──────────────────────────────────────────────────────────
  // When self-hosting, replace these URLs with your own hosted images.
  // Options:
  //   1. Upload to Supabase Storage and use a public URL from your bucket.
  //   2. Place files in /public/images/ and use relative paths (e.g. '/images/logo.png').
  //   3. Use any CDN or web server URL you control.
  logo: 'https://miaoda-conversation-file.s3cdn.medo.dev/user-c3dpi72quz9c/app-c3dvfaf4775t/20260607/Resize_20260607_191016_6333.jpg',

  /** Official lab stamp image (blue circular IHDL stamp) */
  stamp: 'https://miaoda-conversation-file.s3cdn.medo.dev/user-c3dpi72quz9c/app-c3dvfaf4775t/20260605/file_000000001bf871f4a657c6f2a7fd75b6.png',

  /** Address details */
  poBox: 'P.O. BOX',
  location: 'KATORO - GEITA',
  street: 'Bugayambelele Street',

  /** Technician details for report footer */
  technicianName: 'Eliazari Frank',
  technicianTitle: 'Laboratory Technician',
} as const;
