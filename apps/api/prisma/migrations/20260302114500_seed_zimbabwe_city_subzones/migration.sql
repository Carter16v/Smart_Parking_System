-- Seed Zimbabwe city sub-zones (CBD/Mall/Hospital or Transit)
INSERT INTO `zones`
  (`id`, `name`, `code`, `rate_per_min`, `capacity`, `latitude`, `longitude`, `radius_meters`, `enabled`, `peak_multiplier`, `availability_override`, `createdAt`, `updatedAt`)
VALUES
  -- Harare
  ('zw_hre_cbd_a', 'Harare CBD Zone A', 'ZW-HRE-CBD-A', 0.0180, 420, -17.8285000, 31.0473000, 450, true, 1.30, NULL, NOW(3), NOW(3)),
  ('zw_hre_mall', 'Harare Mall & Retail Zone', 'ZW-HRE-MALL', 0.0160, 360, -17.8159000, 31.0396000, 500, true, 1.20, NULL, NOW(3), NOW(3)),
  ('zw_hre_hosp', 'Harare Hospital Zone', 'ZW-HRE-HOSP', 0.0145, 280, -17.8307000, 31.0521000, 450, true, 1.15, NULL, NOW(3), NOW(3)),

  -- Bulawayo
  ('zw_byo_cbd_a', 'Bulawayo CBD Zone A', 'ZW-BYO-CBD-A', 0.0160, 320, -20.1542000, 28.5810000, 450, true, 1.25, NULL, NOW(3), NOW(3)),
  ('zw_byo_mall', 'Bulawayo Mall Zone', 'ZW-BYO-MALL', 0.0140, 260, -20.1684000, 28.5730000, 500, true, 1.15, NULL, NOW(3), NOW(3)),
  ('zw_byo_hosp', 'Bulawayo Hospital Zone', 'ZW-BYO-HOSP', 0.0135, 220, -20.1610000, 28.5926000, 450, true, 1.10, NULL, NOW(3), NOW(3)),

  -- Chitungwiza
  ('zw_chi_cbd_a', 'Chitungwiza Town Centre Zone A', 'ZW-CHI-CBD-A', 0.0140, 250, -18.0122000, 31.0750000, 450, true, 1.15, NULL, NOW(3), NOW(3)),
  ('zw_chi_mall', 'Chitungwiza Retail Zone', 'ZW-CHI-MALL', 0.0130, 220, -18.0161000, 31.0829000, 500, true, 1.10, NULL, NOW(3), NOW(3)),
  ('zw_chi_transit', 'Chitungwiza Transit Zone', 'ZW-CHI-TRANSIT', 0.0120, 180, -18.0212000, 31.0728000, 500, true, 1.05, NULL, NOW(3), NOW(3)),

  -- Mutare
  ('zw_mta_cbd_a', 'Mutare CBD Zone A', 'ZW-MTA-CBD-A', 0.0140, 220, -18.9718000, 32.6675000, 450, true, 1.15, NULL, NOW(3), NOW(3)),
  ('zw_mta_mall', 'Mutare Mall Zone', 'ZW-MTA-MALL', 0.0130, 190, -18.9687000, 32.6594000, 500, true, 1.10, NULL, NOW(3), NOW(3)),
  ('zw_mta_hosp', 'Mutare Hospital Zone', 'ZW-MTA-HOSP', 0.0120, 160, -18.9799000, 32.6737000, 450, true, 1.05, NULL, NOW(3), NOW(3)),

  -- Gweru
  ('zw_gwe_cbd_a', 'Gweru CBD Zone A', 'ZW-GWE-CBD-A', 0.0130, 210, -19.4542000, 29.8129000, 450, true, 1.12, NULL, NOW(3), NOW(3)),
  ('zw_gwe_mall', 'Gweru Mall Zone', 'ZW-GWE-MALL', 0.0120, 180, -19.4472000, 29.8171000, 500, true, 1.08, NULL, NOW(3), NOW(3)),
  ('zw_gwe_hosp', 'Gweru Hospital Zone', 'ZW-GWE-HOSP', 0.0115, 150, -19.4595000, 29.8253000, 450, true, 1.05, NULL, NOW(3), NOW(3)),

  -- Kwekwe
  ('zw_kwk_cbd_a', 'Kwekwe CBD Zone A', 'ZW-KWK-CBD-A', 0.0125, 190, -18.9296000, 29.8112000, 450, true, 1.10, NULL, NOW(3), NOW(3)),
  ('zw_kwk_mall', 'Kwekwe Retail Zone', 'ZW-KWK-MALL', 0.0118, 170, -18.9242000, 29.8168000, 500, true, 1.05, NULL, NOW(3), NOW(3)),
  ('zw_kwk_transit', 'Kwekwe Transit Zone', 'ZW-KWK-TRANSIT', 0.0110, 140, -18.9365000, 29.8074000, 500, true, 1.00, NULL, NOW(3), NOW(3)),

  -- Kadoma
  ('zw_kdm_cbd_a', 'Kadoma CBD Zone A', 'ZW-KDM-CBD-A', 0.0120, 170, -18.3325000, 29.9143000, 450, true, 1.10, NULL, NOW(3), NOW(3)),
  ('zw_kdm_mall', 'Kadoma Retail Zone', 'ZW-KDM-MALL', 0.0113, 150, -18.3371000, 29.9215000, 500, true, 1.05, NULL, NOW(3), NOW(3)),
  ('zw_kdm_hosp', 'Kadoma Hospital Zone', 'ZW-KDM-HOSP', 0.0108, 120, -18.3278000, 29.9094000, 450, true, 1.00, NULL, NOW(3), NOW(3)),

  -- Masvingo
  ('zw_msv_cbd_a', 'Masvingo CBD Zone A', 'ZW-MSV-CBD-A', 0.0120, 170, -20.0732000, 30.8297000, 450, true, 1.10, NULL, NOW(3), NOW(3)),
  ('zw_msv_mall', 'Masvingo Mall Zone', 'ZW-MSV-MALL', 0.0113, 150, -20.0801000, 30.8366000, 500, true, 1.05, NULL, NOW(3), NOW(3)),
  ('zw_msv_hosp', 'Masvingo Hospital Zone', 'ZW-MSV-HOSP', 0.0108, 130, -20.0698000, 30.8442000, 450, true, 1.00, NULL, NOW(3), NOW(3)),

  -- Chinhoyi
  ('zw_chn_cbd_a', 'Chinhoyi CBD Zone A', 'ZW-CHN-CBD-A', 0.0115, 150, -17.3620000, 30.1980000, 450, true, 1.08, NULL, NOW(3), NOW(3)),
  ('zw_chn_mall', 'Chinhoyi Retail Zone', 'ZW-CHN-MALL', 0.0108, 130, -17.3705000, 30.2059000, 500, true, 1.04, NULL, NOW(3), NOW(3)),
  ('zw_chn_hosp', 'Chinhoyi Hospital Zone', 'ZW-CHN-HOSP', 0.0103, 110, -17.3552000, 30.1947000, 450, true, 1.00, NULL, NOW(3), NOW(3)),

  -- Marondera
  ('zw_mrd_cbd_a', 'Marondera CBD Zone A', 'ZW-MRD-CBD-A', 0.0115, 140, -18.1870000, 31.5537000, 450, true, 1.08, NULL, NOW(3), NOW(3)),
  ('zw_mrd_mall', 'Marondera Retail Zone', 'ZW-MRD-MALL', 0.0108, 120, -18.1810000, 31.5473000, 500, true, 1.04, NULL, NOW(3), NOW(3)),
  ('zw_mrd_hosp', 'Marondera Hospital Zone', 'ZW-MRD-HOSP', 0.0103, 100, -18.1928000, 31.5609000, 450, true, 1.00, NULL, NOW(3), NOW(3)),

  -- Bindura
  ('zw_bnd_cbd_a', 'Bindura CBD Zone A', 'ZW-BND-CBD-A', 0.0110, 130, -17.3010000, 31.3300000, 450, true, 1.06, NULL, NOW(3), NOW(3)),
  ('zw_bnd_mall', 'Bindura Retail Zone', 'ZW-BND-MALL', 0.0103, 110, -17.2942000, 31.3375000, 500, true, 1.02, NULL, NOW(3), NOW(3)),
  ('zw_bnd_hosp', 'Bindura Hospital Zone', 'ZW-BND-HOSP', 0.0100, 95, -17.3091000, 31.3246000, 450, true, 1.00, NULL, NOW(3), NOW(3)),

  -- Hwange
  ('zw_hwg_cbd_a', 'Hwange Centre Zone A', 'ZW-HWG-CBD-A', 0.0105, 110, -18.3659000, 26.4852000, 450, true, 1.03, NULL, NOW(3), NOW(3)),
  ('zw_hwg_mall', 'Hwange Market Zone', 'ZW-HWG-MARKET', 0.0100, 95, -18.3591000, 26.4932000, 500, true, 1.00, NULL, NOW(3), NOW(3)),
  ('zw_hwg_transit', 'Hwange Transit Zone', 'ZW-HWG-TRANSIT', 0.0095, 85, -18.3728000, 26.5023000, 500, true, 1.00, NULL, NOW(3), NOW(3)),

  -- Victoria Falls
  ('zw_vfa_cbd_a', 'Victoria Falls CBD Zone A', 'ZW-VFA-CBD-A', 0.0140, 180, -17.9288000, 25.8393000, 450, true, 1.25, NULL, NOW(3), NOW(3)),
  ('zw_vfa_mall', 'Victoria Falls Tourism Retail Zone', 'ZW-VFA-MALL', 0.0130, 160, -17.9229000, 25.8320000, 500, true, 1.20, NULL, NOW(3), NOW(3)),
  ('zw_vfa_transit', 'Victoria Falls Transit Zone', 'ZW-VFA-TRANSIT', 0.0120, 130, -17.9407000, 25.8230000, 500, true, 1.10, NULL, NOW(3), NOW(3))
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
