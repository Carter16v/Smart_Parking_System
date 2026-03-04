-- Seed Zimbabwe city parking zones (one zone per city)
INSERT INTO `zones`
  (`id`, `name`, `code`, `rate_per_min`, `capacity`, `latitude`, `longitude`, `radius_meters`, `enabled`, `peak_multiplier`, `availability_override`, `createdAt`, `updatedAt`)
VALUES
  ('zw_hre_zone', 'Harare CBD Parking Zone', 'ZW-HRE', 0.0167, 850, -17.8252000, 31.0335000, 700, true, 1.25, NULL, NOW(3), NOW(3)),
  ('zw_byo_zone', 'Bulawayo City Centre Parking Zone', 'ZW-BYO', 0.0150, 620, -20.1489000, 28.5331000, 650, true, 1.20, NULL, NOW(3), NOW(3)),
  ('zw_chi_zone', 'Chitungwiza Town Centre Parking Zone', 'ZW-CHI', 0.0133, 540, -18.0127000, 31.0756000, 600, true, 1.15, NULL, NOW(3), NOW(3)),
  ('zw_mta_zone', 'Mutare CBD Parking Zone', 'ZW-MTA', 0.0133, 480, -18.9707000, 32.6709000, 600, true, 1.15, NULL, NOW(3), NOW(3)),
  ('zw_gwe_zone', 'Gweru CBD Parking Zone', 'ZW-GWE', 0.0125, 430, -19.4500000, 29.8167000, 550, true, 1.10, NULL, NOW(3), NOW(3)),
  ('zw_kwk_zone', 'Kwekwe City Centre Parking Zone', 'ZW-KWK', 0.0120, 390, -18.9281000, 29.8149000, 550, true, 1.10, NULL, NOW(3), NOW(3)),
  ('zw_kdm_zone', 'Kadoma CBD Parking Zone', 'ZW-KDM', 0.0117, 360, -18.3333000, 29.9167000, 500, true, 1.08, NULL, NOW(3), NOW(3)),
  ('zw_msv_zone', 'Masvingo City Centre Parking Zone', 'ZW-MSV', 0.0117, 340, -20.0744000, 30.8328000, 500, true, 1.08, NULL, NOW(3), NOW(3)),
  ('zw_chn_zone', 'Chinhoyi CBD Parking Zone', 'ZW-CHN', 0.0110, 300, -17.3667000, 30.2000000, 500, true, 1.05, NULL, NOW(3), NOW(3)),
  ('zw_mrd_zone', 'Marondera Town Centre Parking Zone', 'ZW-MRD', 0.0110, 280, -18.1853000, 31.5519000, 500, true, 1.05, NULL, NOW(3), NOW(3)),
  ('zw_bnd_zone', 'Bindura CBD Parking Zone', 'ZW-BND', 0.0108, 260, -17.3019000, 31.3306000, 450, true, 1.05, NULL, NOW(3), NOW(3)),
  ('zw_hwg_zone', 'Hwange Centre Parking Zone', 'ZW-HWG', 0.0100, 220, -18.3647000, 26.4986000, 450, true, 1.00, NULL, NOW(3), NOW(3)),
  ('zw_vfa_zone', 'Victoria Falls Centre Parking Zone', 'ZW-VFA', 0.0125, 320, -17.9318000, 25.8256000, 550, true, 1.20, NULL, NOW(3), NOW(3))
ON DUPLICATE KEY UPDATE
  `name` = VALUES(`name`),
  `rate_per_min` = VALUES(`rate_per_min`),
  `capacity` = VALUES(`capacity`),
  `latitude` = VALUES(`latitude`),
  `longitude` = VALUES(`longitude`),
  `radius_meters` = VALUES(`radius_meters`),
  `enabled` = VALUES(`enabled`),
  `peak_multiplier` = VALUES(`peak_multiplier`),
  `availability_override` = VALUES(`availability_override`),
  `updatedAt` = VALUES(`updatedAt`);
