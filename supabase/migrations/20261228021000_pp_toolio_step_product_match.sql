-- Align released-family step products with Toolio guided lines and bundled accessories.
-- Apply after 20261228020000_vocab_structure_variation_keys.sql.
-- Re-runnable. ASCII only.

CREATE TEMP TABLE IF NOT EXISTS pp_match_allowed (
  family_key text NOT NULL,
  term_key text NOT NULL,
  PRIMARY KEY (family_key, term_key)
);
TRUNCATE pp_match_allowed;
INSERT INTO pp_match_allowed (family_key, term_key) VALUES
  ('tile-flooring', 'adjustable-wrench-10in'),
  ('tile-flooring', 'alkali-resistant-seam-tape-5in-33ft'),
  ('tile-flooring', 'angle-grinder-4-5in'),
  ('tile-flooring', 'angle-grinder-wheel-4-5in-tile-cutter'),
  ('tile-flooring', 'appliance-dolly-800lb'),
  ('tile-flooring', 'bolt-cutter-24in'),
  ('tile-flooring', 'broom-dustpan'),
  ('tile-flooring', 'bucket-5gal'),
  ('tile-flooring', 'bucket-liner-5pack'),
  ('tile-flooring', 'bucket-scoop-5gal'),
  ('tile-flooring', 'carpenter-pencils-1'),
  ('tile-flooring', 'carpenter-pencils-6pack'),
  ('tile-flooring', 'caulk-gun-10oz'),
  ('tile-flooring', 'caulk-gun-29oz'),
  ('tile-flooring', 'caulk-removal-tool'),
  ('tile-flooring', 'caulk-silicone-clear-10oz'),
  ('tile-flooring', 'caution-tape-100ft'),
  ('tile-flooring', 'caution-tape-3in-1000ft'),
  ('tile-flooring', 'cement-board'),
  ('tile-flooring', 'cement-board-screw-1-1-4-750'),
  ('tile-flooring', 'cement-board-screw-1-5-8-140'),
  ('tile-flooring', 'chalk-line'),
  ('tile-flooring', 'circular-saw'),
  ('tile-flooring', 'cleaning-toothbrush-1'),
  ('tile-flooring', 'compass-scribe'),
  ('tile-flooring', 'contour-gauge'),
  ('tile-flooring', 'contractor-trash-bags-42gal-10'),
  ('tile-flooring', 'coping-saw'),
  ('tile-flooring', 'degreasing-cleaner-1gal'),
  ('tile-flooring', 'degreasing-cleaner-32oz'),
  ('tile-flooring', 'dewalt-60v-20v-charger'),
  ('tile-flooring', 'dewalt-battery-20v-2ah'),
  ('tile-flooring', 'dewalt-battery-20v-4ah'),
  ('tile-flooring', 'dewalt-battery-60v-6ah'),
  ('tile-flooring', 'diamond-drilling-kit'),
  ('tile-flooring', 'diamond-polishing-blocks'),
  ('tile-flooring', 'digital-angle-finder'),
  ('tile-flooring', 'drop-cloth-12x15'),
  ('tile-flooring', 'drop-cloth-9x12'),
  ('tile-flooring', 'extension-cord-100ft'),
  ('tile-flooring', 'extension-cord-50ft'),
  ('tile-flooring', 'face-mask-1pack'),
  ('tile-flooring', 'finish-nailer-15ga'),
  ('tile-flooring', 'finish-nailer-16ga'),
  ('tile-flooring', 'finish-nailer-brad'),
  ('tile-flooring', 'finish-nailer-pin'),
  ('tile-flooring', 'floor-scraper'),
  ('tile-flooring', 'floor-tile'),
  ('tile-flooring', 'foam-cutting-board-2x2'),
  ('tile-flooring', 'grout'),
  ('tile-flooring', 'grout-brush'),
  ('tile-flooring', 'grout-float-12in'),
  ('tile-flooring', 'grout-float-margin'),
  ('tile-flooring', 'grout-scraper'),
  ('tile-flooring', 'hammer-framing'),
  ('tile-flooring', 'hammer-light'),
  ('tile-flooring', 'jigsaw'),
  ('tile-flooring', 'knee-pads'),
  ('tile-flooring', 'level-12in'),
  ('tile-flooring', 'level-level-24'),
  ('tile-flooring', 'level-level-48'),
  ('tile-flooring', 'level-level-72'),
  ('tile-flooring', 'leveling-laser'),
  ('tile-flooring', 'manual-tile-cutter-24in'),
  ('tile-flooring', 'margin-trowel'),
  ('tile-flooring', 'measuring-pitcher'),
  ('tile-flooring', 'miter-clamp-kit'),
  ('tile-flooring', 'miter-saw-12in'),
  ('tile-flooring', 'moisture-meter-pin'),
  ('tile-flooring', 'mortar-mixer'),
  ('tile-flooring', 'nitrile-gloves-large-50'),
  ('tile-flooring', 'nitrile-gloves-medium-50'),
  ('tile-flooring', 'nitrile-gloves-one-size-10'),
  ('tile-flooring', 'non-contact-voltage-tester'),
  ('tile-flooring', 'notched-trowel-half-in'),
  ('tile-flooring', 'notched-trowel-quarter-in'),
  ('tile-flooring', 'notched-trowel-three-eighth-in'),
  ('tile-flooring', 'notched-trowel-v-1-4-3-16'),
  ('tile-flooring', 'oscillating-multi-tool'),
  ('tile-flooring', 'paint-roller-cover-9in-1-2nap'),
  ('tile-flooring', 'paint-roller-cover-9in-1-4nap'),
  ('tile-flooring', 'paint-roller-cover-9in-3-4nap'),
  ('tile-flooring', 'paint-roller-cover-9in-3-8nap'),
  ('tile-flooring', 'paint-roller-frame'),
  ('tile-flooring', 'paint-roller-tray-9in'),
  ('tile-flooring', 'painters-tape-1-5in'),
  ('tile-flooring', 'painters-tape-1in'),
  ('tile-flooring', 'painters-tape-2in'),
  ('tile-flooring', 'permanent-marker-1'),
  ('tile-flooring', 'pliers-linesman'),
  ('tile-flooring', 'pliers-needle-nose'),
  ('tile-flooring', 'portable-work-bench'),
  ('tile-flooring', 'portable-work-light-compact-20v'),
  ('tile-flooring', 'portable-work-light-large-120v'),
  ('tile-flooring', 'power-drill'),
  ('tile-flooring', 'ppe-ear-plugs-disp-10pack'),
  ('tile-flooring', 'ppe-ear-plugs-disp-1pack'),
  ('tile-flooring', 'ppe-ear-plugs-disp-2pack'),
  ('tile-flooring', 'ppe-gloves-large'),
  ('tile-flooring', 'ppe-gloves-medium'),
  ('tile-flooring', 'ppe-gloves-small'),
  ('tile-flooring', 'ppe-gloves-xl'),
  ('tile-flooring', 'pry-bar'),
  ('tile-flooring', 'putty-knife-1in'),
  ('tile-flooring', 'putty-knife-3in'),
  ('tile-flooring', 'reciprocating-saw'),
  ('tile-flooring', 'respirator-3pack'),
  ('tile-flooring', 'rotary-hammer'),
  ('tile-flooring', 'rubber-mallet-large'),
  ('tile-flooring', 'safety-glasses-1pair'),
  ('tile-flooring', 'screwdriver-bit-set'),
  ('tile-flooring', 'screwdriver-multi-bit-magnetic'),
  ('tile-flooring', 'seam-roller'),
  ('tile-flooring', 'self-leveling-underlayment'),
  ('tile-flooring', 'shop-vac-10gal'),
  ('tile-flooring', 'shop-vac-16gal'),
  ('tile-flooring', 'speed-square-12in'),
  ('tile-flooring', 'speed-square-7in'),
  ('tile-flooring', 'sponge-grouting-3pack'),
  ('tile-flooring', 'tape-measure-tape-measure-100-ft'),
  ('tile-flooring', 'tape-measure-tape-measure-25-ft'),
  ('tile-flooring', 'thinset-mortar-50lb'),
  ('tile-flooring', 'tile-addon-gauge-rake'),
  ('tile-flooring', 'tile-addon-spiked-shoes'),
  ('tile-flooring', 'tile-glass-suction-cup-double-6in'),
  ('tile-flooring', 'tile-leveling-cap-100'),
  ('tile-flooring', 'tile-leveling-clips-1-16-100'),
  ('tile-flooring', 'tile-leveling-clips-1-8-100'),
  ('tile-flooring', 'tile-puck'),
  ('tile-flooring', 'tile-saw-10in'),
  ('tile-flooring', 'tile-spacer-1-16'),
  ('tile-flooring', 'tile-spacer-1-4'),
  ('tile-flooring', 'tile-spacer-1-8'),
  ('tile-flooring', 'tile-spacer-3-16'),
  ('tile-flooring', 'tile-spacer-3-8'),
  ('tile-flooring', 'timer'),
  ('tile-flooring', 'toilet-lifter-handle'),
  ('tile-flooring', 'trim-pieces'),
  ('tile-flooring', 'trim-puller'),
  ('tile-flooring', 'uncoupling-membrane'),
  ('tile-flooring', 'utility-knife'),
  ('tile-flooring', 'water-hose-100ft'),
  ('tile-flooring', 'wax-pencil-1'),
  ('tile-flooring', 'wax-ring-3-4in'),
  ('tile-flooring', 'wedge-spacer-100pack'),
  ('tile-flooring', 'wet-floor-sign'),
  ('tile-flooring', 'wood-glue-16oz'),
  ('tile-backsplash', 'alkali-resistant-seam-tape-5in-33ft'),
  ('tile-backsplash', 'angle-grinder-4-5in'),
  ('tile-backsplash', 'angle-grinder-wheel-4-5in-tile-cutter'),
  ('tile-backsplash', 'broom-dustpan'),
  ('tile-backsplash', 'bucket-5gal'),
  ('tile-backsplash', 'bucket-liner-5pack'),
  ('tile-backsplash', 'bucket-scoop-5gal'),
  ('tile-backsplash', 'carpenter-pencils-1'),
  ('tile-backsplash', 'carpenter-pencils-6pack'),
  ('tile-backsplash', 'caulk-gun-10oz'),
  ('tile-backsplash', 'caulk-gun-29oz'),
  ('tile-backsplash', 'caulk-removal-tool'),
  ('tile-backsplash', 'caulk-silicone-clear-10oz'),
  ('tile-backsplash', 'cement-board'),
  ('tile-backsplash', 'cement-board-screw-1-1-4-750'),
  ('tile-backsplash', 'cement-board-screw-1-5-8-140'),
  ('tile-backsplash', 'chalk-line'),
  ('tile-backsplash', 'cleaning-toothbrush-1'),
  ('tile-backsplash', 'compass-scribe'),
  ('tile-backsplash', 'contour-gauge'),
  ('tile-backsplash', 'contractor-trash-bags-42gal-10'),
  ('tile-backsplash', 'degreasing-cleaner-1gal'),
  ('tile-backsplash', 'degreasing-cleaner-32oz'),
  ('tile-backsplash', 'dewalt-60v-20v-charger'),
  ('tile-backsplash', 'dewalt-battery-20v-2ah'),
  ('tile-backsplash', 'dewalt-battery-20v-4ah'),
  ('tile-backsplash', 'dewalt-battery-60v-6ah'),
  ('tile-backsplash', 'diamond-drilling-kit'),
  ('tile-backsplash', 'diamond-polishing-blocks'),
  ('tile-backsplash', 'drop-cloth-12x15'),
  ('tile-backsplash', 'drop-cloth-9x12'),
  ('tile-backsplash', 'electrical-box-shim-10'),
  ('tile-backsplash', 'electrical-box-shim-25'),
  ('tile-backsplash', 'extension-cord-100ft'),
  ('tile-backsplash', 'extension-cord-50ft'),
  ('tile-backsplash', 'face-mask-1pack'),
  ('tile-backsplash', 'floor-tile'),
  ('tile-backsplash', 'foam-cutting-board-2x2'),
  ('tile-backsplash', 'grout'),
  ('tile-backsplash', 'grout-brush'),
  ('tile-backsplash', 'grout-float-12in'),
  ('tile-backsplash', 'grout-float-margin'),
  ('tile-backsplash', 'grout-scraper'),
  ('tile-backsplash', 'hammer-framing'),
  ('tile-backsplash', 'hammer-light'),
  ('tile-backsplash', 'level-12in'),
  ('tile-backsplash', 'level-level-24'),
  ('tile-backsplash', 'level-level-48'),
  ('tile-backsplash', 'level-level-72'),
  ('tile-backsplash', 'leveling-laser'),
  ('tile-backsplash', 'manual-tile-cutter-24in'),
  ('tile-backsplash', 'margin-trowel'),
  ('tile-backsplash', 'measuring-pitcher'),
  ('tile-backsplash', 'mortar-mixer'),
  ('tile-backsplash', 'nitrile-gloves-large-50'),
  ('tile-backsplash', 'nitrile-gloves-medium-50'),
  ('tile-backsplash', 'nitrile-gloves-one-size-10'),
  ('tile-backsplash', 'non-contact-voltage-tester'),
  ('tile-backsplash', 'notched-trowel-half-in'),
  ('tile-backsplash', 'notched-trowel-quarter-in'),
  ('tile-backsplash', 'notched-trowel-three-eighth-in'),
  ('tile-backsplash', 'oscillating-multi-tool'),
  ('tile-backsplash', 'paint-roller-cover-9in-1-2nap'),
  ('tile-backsplash', 'paint-roller-cover-9in-1-4nap'),
  ('tile-backsplash', 'paint-roller-cover-9in-3-4nap'),
  ('tile-backsplash', 'paint-roller-cover-9in-3-8nap'),
  ('tile-backsplash', 'painters-tape-1-5in'),
  ('tile-backsplash', 'painters-tape-1in'),
  ('tile-backsplash', 'painters-tape-2in'),
  ('tile-backsplash', 'permanent-marker-1'),
  ('tile-backsplash', 'portable-work-bench'),
  ('tile-backsplash', 'portable-work-light-compact-20v'),
  ('tile-backsplash', 'portable-work-light-large-120v'),
  ('tile-backsplash', 'power-drill'),
  ('tile-backsplash', 'ppe-ear-plugs-disp-10pack'),
  ('tile-backsplash', 'ppe-ear-plugs-disp-1pack'),
  ('tile-backsplash', 'ppe-ear-plugs-disp-2pack'),
  ('tile-backsplash', 'ppe-gloves-large'),
  ('tile-backsplash', 'ppe-gloves-medium'),
  ('tile-backsplash', 'ppe-gloves-small'),
  ('tile-backsplash', 'ppe-gloves-xl'),
  ('tile-backsplash', 'putty-knife-1in'),
  ('tile-backsplash', 'putty-knife-3in'),
  ('tile-backsplash', 'respirator-3pack'),
  ('tile-backsplash', 'rubber-mallet-large'),
  ('tile-backsplash', 'safety-glasses-1pair'),
  ('tile-backsplash', 'screwdriver-bit-set'),
  ('tile-backsplash', 'screwdriver-flathead'),
  ('tile-backsplash', 'shop-vac-10gal'),
  ('tile-backsplash', 'shop-vac-16gal'),
  ('tile-backsplash', 'speed-square-12in'),
  ('tile-backsplash', 'speed-square-7in'),
  ('tile-backsplash', 'sponge-grouting-3pack'),
  ('tile-backsplash', 'tape-measure-tape-measure-100-ft'),
  ('tile-backsplash', 'tape-measure-tape-measure-25-ft'),
  ('tile-backsplash', 'thinset-mortar-50lb'),
  ('tile-backsplash', 'tile-glass-suction-cup-double-6in'),
  ('tile-backsplash', 'tile-leveling-clips-1-8-100'),
  ('tile-backsplash', 'tile-nipper'),
  ('tile-backsplash', 'tile-saw-10in'),
  ('tile-backsplash', 'tile-spacer-1-16'),
  ('tile-backsplash', 'tile-spacer-1-4'),
  ('tile-backsplash', 'tile-spacer-1-8'),
  ('tile-backsplash', 'tile-spacer-3-16'),
  ('tile-backsplash', 'tile-spacer-3-8'),
  ('tile-backsplash', 'timer'),
  ('tile-backsplash', 'trim-pieces'),
  ('tile-backsplash', 'utility-knife'),
  ('tile-backsplash', 'water-hose-100ft'),
  ('tile-backsplash', 'wax-pencil-1'),
  ('tile-backsplash', 'wedge-spacer-100pack'),
  ('tile-backsplash', 'wood-glue-16oz'),
  ('tile-shower', 'acrylic-bathtub'),
  ('tile-shower', 'acrylic-shower-base'),
  ('tile-shower', 'adjustable-wrench-10in'),
  ('tile-shower', 'alkali-resistant-seam-tape-5in-33ft'),
  ('tile-shower', 'angle-grinder-4-5in'),
  ('tile-shower', 'angle-grinder-wheel-4-5in-tile-cutter'),
  ('tile-shower', 'board-seam-sealant'),
  ('tile-shower', 'broom-dustpan'),
  ('tile-shower', 'bucket-5gal'),
  ('tile-shower', 'bucket-liner-5pack'),
  ('tile-shower', 'bucket-scoop-5gal'),
  ('tile-shower', 'carpenter-pencils-1'),
  ('tile-shower', 'carpenter-pencils-6pack'),
  ('tile-shower', 'caulk-gun-10oz'),
  ('tile-shower', 'caulk-gun-29oz'),
  ('tile-shower', 'caulk-removal-tool'),
  ('tile-shower', 'caulk-silicone-clear-10oz'),
  ('tile-shower', 'cement-board'),
  ('tile-shower', 'cement-board-screw-1-1-4-750'),
  ('tile-shower', 'cement-board-screw-1-5-8-140'),
  ('tile-shower', 'chalk-line'),
  ('tile-shower', 'cleaning-toothbrush-1'),
  ('tile-shower', 'compass-scribe'),
  ('tile-shower', 'contour-gauge'),
  ('tile-shower', 'contractor-trash-bags-42gal-10'),
  ('tile-shower', 'deburring-tool'),
  ('tile-shower', 'deck-mud'),
  ('tile-shower', 'degreasing-cleaner-1gal'),
  ('tile-shower', 'degreasing-cleaner-32oz'),
  ('tile-shower', 'dewalt-60v-20v-charger'),
  ('tile-shower', 'dewalt-battery-20v-2ah'),
  ('tile-shower', 'dewalt-battery-20v-4ah'),
  ('tile-shower', 'dewalt-battery-60v-6ah'),
  ('tile-shower', 'diamond-drilling-kit'),
  ('tile-shower', 'diamond-polishing-blocks'),
  ('tile-shower', 'drop-cloth-12x15'),
  ('tile-shower', 'drop-cloth-9x12'),
  ('tile-shower', 'extension-cord-100ft'),
  ('tile-shower', 'extension-cord-50ft'),
  ('tile-shower', 'face-mask-1pack'),
  ('tile-shower', 'finishing-trowel'),
  ('tile-shower', 'floor-scraper'),
  ('tile-shower', 'floor-tile'),
  ('tile-shower', 'foam-board-fastener'),
  ('tile-shower', 'foam-cutting-board-2x2'),
  ('tile-shower', 'foam-shower-base'),
  ('tile-shower', 'grout'),
  ('tile-shower', 'grout-brush'),
  ('tile-shower', 'grout-float-12in'),
  ('tile-shower', 'grout-float-margin'),
  ('tile-shower', 'grout-scraper'),
  ('tile-shower', 'hammer-framing'),
  ('tile-shower', 'hammer-light'),
  ('tile-shower', 'hand-float'),
  ('tile-shower', 'internal-pipe-cutter'),
  ('tile-shower', 'knee-pads'),
  ('tile-shower', 'ladder-ladder-6-ft'),
  ('tile-shower', 'level-12in'),
  ('tile-shower', 'level-level-24'),
  ('tile-shower', 'level-level-48'),
  ('tile-shower', 'level-level-72'),
  ('tile-shower', 'leveling-laser'),
  ('tile-shower', 'liquid-waterproofing-membrane'),
  ('tile-shower', 'manual-tile-cutter-24in'),
  ('tile-shower', 'margin-trowel'),
  ('tile-shower', 'measuring-pitcher'),
  ('tile-shower', 'mortar-mixer'),
  ('tile-shower', 'nitrile-gloves-large-50'),
  ('tile-shower', 'nitrile-gloves-medium-50'),
  ('tile-shower', 'nitrile-gloves-one-size-10'),
  ('tile-shower', 'notched-trowel-half-in'),
  ('tile-shower', 'notched-trowel-quarter-in'),
  ('tile-shower', 'notched-trowel-three-eighth-in'),
  ('tile-shower', 'oscillating-multi-tool'),
  ('tile-shower', 'paint-brush-1in-angle-soft'),
  ('tile-shower', 'paint-brush-2-5in-angle-soft'),
  ('tile-shower', 'paint-brush-2in-flat-soft'),
  ('tile-shower', 'paint-brush-2in-flat-stiff-nylon'),
  ('tile-shower', 'paint-brush-3in-flat-med-stiff'),
  ('tile-shower', 'paint-brush-3in-flat-stiff-nylon'),
  ('tile-shower', 'paint-brush-4in-flat-stiff-nylon'),
  ('tile-shower', 'paint-roller-cover-9in-1-2nap'),
  ('tile-shower', 'paint-roller-cover-9in-1-4nap'),
  ('tile-shower', 'paint-roller-cover-9in-3-4nap'),
  ('tile-shower', 'paint-roller-cover-9in-3-8nap'),
  ('tile-shower', 'paint-roller-frame'),
  ('tile-shower', 'paint-roller-tray-9in'),
  ('tile-shower', 'paint-roller-tray-liner-9in'),
  ('tile-shower', 'painters-tape-1-5in'),
  ('tile-shower', 'painters-tape-1in'),
  ('tile-shower', 'painters-tape-2in'),
  ('tile-shower', 'permanent-marker-1'),
  ('tile-shower', 'portable-work-bench'),
  ('tile-shower', 'portable-work-light-compact-20v'),
  ('tile-shower', 'portable-work-light-large-120v'),
  ('tile-shower', 'power-drill'),
  ('tile-shower', 'ppe-ear-plugs-disp-10pack'),
  ('tile-shower', 'ppe-ear-plugs-disp-1pack'),
  ('tile-shower', 'ppe-ear-plugs-disp-2pack'),
  ('tile-shower', 'ppe-gloves-large'),
  ('tile-shower', 'ppe-gloves-medium'),
  ('tile-shower', 'ppe-gloves-small'),
  ('tile-shower', 'ppe-gloves-xl'),
  ('tile-shower', 'pry-bar'),
  ('tile-shower', 'putty-knife-1in'),
  ('tile-shower', 'putty-knife-3in'),
  ('tile-shower', 'pvc-cement'),
  ('tile-shower', 'pvc-pipe-cutter'),
  ('tile-shower', 'pvc-primer'),
  ('tile-shower', 'respirator-3pack'),
  ('tile-shower', 'rotary-hammer'),
  ('tile-shower', 'rubber-mallet-large'),
  ('tile-shower', 'safety-glasses-1pair'),
  ('tile-shower', 'screwdriver-bit-set'),
  ('tile-shower', 'shop-vac-10gal'),
  ('tile-shower', 'shop-vac-16gal'),
  ('tile-shower', 'shower-drain'),
  ('tile-shower', 'shower-drain-test-plug-130'),
  ('tile-shower', 'shower-pan-liner'),
  ('tile-shower', 'speed-square-12in'),
  ('tile-shower', 'speed-square-7in'),
  ('tile-shower', 'sponge-grouting-3pack'),
  ('tile-shower', 'tape-measure-tape-measure-100-ft'),
  ('tile-shower', 'tape-measure-tape-measure-25-ft'),
  ('tile-shower', 'thinset-mortar-50lb'),
  ('tile-shower', 'tile-glass-suction-cup-double-6in'),
  ('tile-shower', 'tile-leveling-cap-100'),
  ('tile-shower', 'tile-leveling-clips-1-16-100'),
  ('tile-shower', 'tile-leveling-clips-1-8-100'),
  ('tile-shower', 'tile-puck'),
  ('tile-shower', 'tile-saw-10in'),
  ('tile-shower', 'tile-spacer-1-16'),
  ('tile-shower', 'tile-spacer-1-4'),
  ('tile-shower', 'tile-spacer-1-8'),
  ('tile-shower', 'tile-spacer-3-16'),
  ('tile-shower', 'tile-spacer-3-8'),
  ('tile-shower', 'timer'),
  ('tile-shower', 'trim-pieces'),
  ('tile-shower', 'trim-puller'),
  ('tile-shower', 'tub-drain'),
  ('tile-shower', 'tub-drain-wrench'),
  ('tile-shower', 'utility-knife'),
  ('tile-shower', 'water-hose-100ft'),
  ('tile-shower', 'waterproof-cement-board'),
  ('tile-shower', 'waterproof-foam-board'),
  ('tile-shower', 'wax-pencil-1'),
  ('tile-shower', 'wedge-spacer-100pack'),
  ('tile-shower', 'wood-glue-16oz'),
  ('interior-painting', 'automated-paint-roller'),
  ('interior-painting', 'carpenter-pencils-1'),
  ('interior-painting', 'carpenter-pencils-6pack'),
  ('interior-painting', 'carpet-fan-large'),
  ('interior-painting', 'carpet-fan-medium'),
  ('interior-painting', 'caulk-acrylic-latex-white-10oz'),
  ('interior-painting', 'caulk-gun-10oz'),
  ('interior-painting', 'caulk-gun-29oz'),
  ('interior-painting', 'caulk-removal-tool'),
  ('interior-painting', 'contractor-trash-bags-42gal-10'),
  ('interior-painting', 'degreasing-cleaner-1gal'),
  ('interior-painting', 'degreasing-cleaner-32oz'),
  ('interior-painting', 'dewalt-60v-20v-charger'),
  ('interior-painting', 'dewalt-battery-20v-2ah'),
  ('interior-painting', 'dewalt-battery-20v-4ah'),
  ('interior-painting', 'dewalt-battery-60v-6ah'),
  ('interior-painting', 'drop-cloth-12x15'),
  ('interior-painting', 'drop-cloth-9x12'),
  ('interior-painting', 'drywall-mesh-tape-2in'),
  ('interior-painting', 'drywall-mud-pan'),
  ('interior-painting', 'drywall-pole-sander'),
  ('interior-painting', 'drywall-repair-patch-4x4'),
  ('interior-painting', 'drywall-repair-patch-6x6'),
  ('interior-painting', 'drywall-sandpaper'),
  ('interior-painting', 'drywall-saw'),
  ('interior-painting', 'drywall-taping-knife-12in'),
  ('interior-painting', 'drywall-taping-knife-6in'),
  ('interior-painting', 'extension-cord-100ft'),
  ('interior-painting', 'extension-cord-50ft'),
  ('interior-painting', 'face-mask-1pack'),
  ('interior-painting', 'faceplate-screws-white-10pack'),
  ('interior-painting', 'hammer-framing'),
  ('interior-painting', 'hammer-light'),
  ('interior-painting', 'heat-gun'),
  ('interior-painting', 'inv-ip-addon-drywall-knives-24in'),
  ('interior-painting', 'joint-compound-1gal'),
  ('interior-painting', 'joint-compound-3-5gal'),
  ('interior-painting', 'knee-pads'),
  ('interior-painting', 'ladder-26ft'),
  ('interior-painting', 'ladder-ladder-16-ft'),
  ('interior-painting', 'ladder-ladder-6-ft'),
  ('interior-painting', 'lead-test-kit-2swab'),
  ('interior-painting', 'lead-test-kit-8swab'),
  ('interior-painting', 'mini-paint-roller'),
  ('interior-painting', 'nitrile-gloves-large-50'),
  ('interior-painting', 'nitrile-gloves-medium-50'),
  ('interior-painting', 'nitrile-gloves-one-size-10'),
  ('interior-painting', 'oscillating-multi-tool'),
  ('interior-painting', 'paint'),
  ('interior-painting', 'paint-brush-1in-angle-soft'),
  ('interior-painting', 'paint-brush-2-5in-angle-soft'),
  ('interior-painting', 'paint-brush-2in-flat-soft'),
  ('interior-painting', 'paint-brush-2in-flat-stiff-nylon'),
  ('interior-painting', 'paint-brush-3in-flat-med-stiff'),
  ('interior-painting', 'paint-brush-3in-flat-stiff-nylon'),
  ('interior-painting', 'paint-brush-4in-flat-stiff-nylon'),
  ('interior-painting', 'paint-bucket-opener-1gal'),
  ('interior-painting', 'paint-bucket-opener-5gal'),
  ('interior-painting', 'paint-edge-guard'),
  ('interior-painting', 'paint-edger-tool'),
  ('interior-painting', 'paint-mix-sticks-1'),
  ('interior-painting', 'paint-mixer-paddle-1gal'),
  ('interior-painting', 'paint-mixer-paddle-5gal'),
  ('interior-painting', 'paint-pail'),
  ('interior-painting', 'paint-pail-liner-32oz'),
  ('interior-painting', 'paint-roller-cover-9in-1-2nap'),
  ('interior-painting', 'paint-roller-cover-9in-1-4nap'),
  ('interior-painting', 'paint-roller-cover-9in-3-4nap'),
  ('interior-painting', 'paint-roller-cover-9in-3-8nap'),
  ('interior-painting', 'paint-roller-frame'),
  ('interior-painting', 'paint-roller-stick'),
  ('interior-painting', 'paint-roller-tray-9in'),
  ('interior-painting', 'paint-roller-tray-liner-9in'),
  ('interior-painting', 'paint-scraper'),
  ('interior-painting', 'paint-sprayer-large'),
  ('interior-painting', 'paint-sprayer-portable'),
  ('interior-painting', 'paint-strainer-5gal'),
  ('interior-painting', 'paint-thinner-eco-gallon'),
  ('interior-painting', 'paint-thinner-eco-quart'),
  ('interior-painting', 'painters-multi-tool'),
  ('interior-painting', 'painters-tape-1-5in'),
  ('interior-painting', 'painters-tape-1in'),
  ('interior-painting', 'painters-tape-2in'),
  ('interior-painting', 'painting-extension-pole'),
  ('interior-painting', 'permanent-marker-1'),
  ('interior-painting', 'plastic-bags-1gal-10'),
  ('interior-painting', 'plastic-sheeting-20x25'),
  ('interior-painting', 'portable-work-light-compact-20v'),
  ('interior-painting', 'portable-work-light-large-120v'),
  ('interior-painting', 'power-drill'),
  ('interior-painting', 'ppe-ear-plugs-disp-10pack'),
  ('interior-painting', 'ppe-ear-plugs-disp-1pack'),
  ('interior-painting', 'ppe-ear-plugs-disp-2pack'),
  ('interior-painting', 'ppe-gloves-large'),
  ('interior-painting', 'ppe-gloves-medium'),
  ('interior-painting', 'ppe-gloves-small'),
  ('interior-painting', 'ppe-gloves-xl'),
  ('interior-painting', 'primer'),
  ('interior-painting', 'putty-knife-1in'),
  ('interior-painting', 'putty-knife-3in'),
  ('interior-painting', 'random-orbital-sander-5in'),
  ('interior-painting', 'respirator-3pack'),
  ('interior-painting', 'safety-glasses-1pair'),
  ('interior-painting', 'sanding-pads-5in-120'),
  ('interior-painting', 'sanding-pads-5in-220'),
  ('interior-painting', 'sanding-pads-5in-80'),
  ('interior-painting', 'sanding-sponge-120'),
  ('interior-painting', 'sanding-sponge-80'),
  ('interior-painting', 'sanding-sponge-fine'),
  ('interior-painting', 'screwdriver-multi-bit-magnetic'),
  ('interior-painting', 'setting-joint-compound-20min-18lb'),
  ('interior-painting', 'setting-joint-compound-45min-18lb'),
  ('interior-painting', 'setting-joint-compound-5min-18lb'),
  ('interior-painting', 'setting-joint-compound-90min-18lb'),
  ('interior-painting', 'spackling-32oz'),
  ('interior-painting', 'spackling-8oz'),
  ('interior-painting', 'sponge-cleaning-1'),
  ('interior-painting', 'timer'),
  ('interior-painting', 'utility-knife'),
  ('interior-painting', 'water-hose-100ft'),
  ('interior-painting', 'wire-brush-stainless-steel'),
  ('interior-painting', 'wood-filler-exterior-16oz'),
  ('interior-painting', 'wood-filler-exterior-32oz'),
  ('interior-painting', 'wood-filler-interior-32oz'),
  ('exterior-painting', 'automated-paint-roller'),
  ('exterior-painting', 'carpenter-pencils-1'),
  ('exterior-painting', 'carpenter-pencils-6pack'),
  ('exterior-painting', 'caulk-acrylic-latex-white-10oz'),
  ('exterior-painting', 'caulk-gun-10oz'),
  ('exterior-painting', 'caulk-gun-29oz'),
  ('exterior-painting', 'caulk-removal-tool'),
  ('exterior-painting', 'contractor-trash-bags-42gal-10'),
  ('exterior-painting', 'degreasing-cleaner-1gal'),
  ('exterior-painting', 'degreasing-cleaner-32oz'),
  ('exterior-painting', 'dewalt-60v-20v-charger'),
  ('exterior-painting', 'dewalt-battery-20v-2ah'),
  ('exterior-painting', 'dewalt-battery-20v-4ah'),
  ('exterior-painting', 'dewalt-battery-60v-6ah'),
  ('exterior-painting', 'drop-cloth-12x15'),
  ('exterior-painting', 'drop-cloth-9x12'),
  ('exterior-painting', 'extension-cord-100ft'),
  ('exterior-painting', 'extension-cord-50ft'),
  ('exterior-painting', 'face-mask-1pack'),
  ('exterior-painting', 'faceplate-screws-white-10pack'),
  ('exterior-painting', 'hammer-framing'),
  ('exterior-painting', 'hammer-light'),
  ('exterior-painting', 'heat-gun'),
  ('exterior-painting', 'knee-pads'),
  ('exterior-painting', 'ladder-26ft'),
  ('exterior-painting', 'ladder-ladder-16-ft'),
  ('exterior-painting', 'ladder-ladder-6-ft'),
  ('exterior-painting', 'lead-test-kit-2swab'),
  ('exterior-painting', 'lead-test-kit-8swab'),
  ('exterior-painting', 'mini-paint-roller'),
  ('exterior-painting', 'nitrile-gloves-large-50'),
  ('exterior-painting', 'nitrile-gloves-medium-50'),
  ('exterior-painting', 'nitrile-gloves-one-size-10'),
  ('exterior-painting', 'oscillating-multi-tool'),
  ('exterior-painting', 'paint'),
  ('exterior-painting', 'paint-brush-1in-angle-soft'),
  ('exterior-painting', 'paint-brush-2-5in-angle-soft'),
  ('exterior-painting', 'paint-brush-2in-flat-soft'),
  ('exterior-painting', 'paint-brush-2in-flat-stiff-nylon'),
  ('exterior-painting', 'paint-brush-3in-flat-med-stiff'),
  ('exterior-painting', 'paint-brush-3in-flat-stiff-nylon'),
  ('exterior-painting', 'paint-brush-4in-flat-stiff-nylon'),
  ('exterior-painting', 'paint-bucket-opener-1gal'),
  ('exterior-painting', 'paint-bucket-opener-5gal'),
  ('exterior-painting', 'paint-mix-sticks-1'),
  ('exterior-painting', 'paint-pail'),
  ('exterior-painting', 'paint-pail-liner-32oz'),
  ('exterior-painting', 'paint-roller-cover-9in-1-2nap'),
  ('exterior-painting', 'paint-roller-cover-9in-1-4nap'),
  ('exterior-painting', 'paint-roller-cover-9in-3-4nap'),
  ('exterior-painting', 'paint-roller-cover-9in-3-8nap'),
  ('exterior-painting', 'paint-roller-frame'),
  ('exterior-painting', 'paint-roller-stick'),
  ('exterior-painting', 'paint-roller-tray-9in'),
  ('exterior-painting', 'paint-roller-tray-liner-9in'),
  ('exterior-painting', 'paint-scraper'),
  ('exterior-painting', 'paint-sprayer-large'),
  ('exterior-painting', 'paint-sprayer-portable'),
  ('exterior-painting', 'paint-strainer-5gal'),
  ('exterior-painting', 'paint-thinner-eco-gallon'),
  ('exterior-painting', 'paint-thinner-eco-quart'),
  ('exterior-painting', 'painters-multi-tool'),
  ('exterior-painting', 'painters-tape-1-5in'),
  ('exterior-painting', 'painters-tape-1in'),
  ('exterior-painting', 'painters-tape-2in'),
  ('exterior-painting', 'painting-extension-pole'),
  ('exterior-painting', 'permanent-marker-1'),
  ('exterior-painting', 'plastic-bags-1gal-10'),
  ('exterior-painting', 'plastic-sheeting-20x25'),
  ('exterior-painting', 'ppe-ear-plugs-disp-10pack'),
  ('exterior-painting', 'ppe-ear-plugs-disp-1pack'),
  ('exterior-painting', 'ppe-ear-plugs-disp-2pack'),
  ('exterior-painting', 'ppe-gloves-large'),
  ('exterior-painting', 'ppe-gloves-medium'),
  ('exterior-painting', 'ppe-gloves-small'),
  ('exterior-painting', 'ppe-gloves-xl'),
  ('exterior-painting', 'pressure-washer-electric'),
  ('exterior-painting', 'pressure-washer-extension-wand'),
  ('exterior-painting', 'pressure-washer-gas'),
  ('exterior-painting', 'pressure-washer-heavy-gas'),
  ('exterior-painting', 'pressure-washer-hose-extension'),
  ('exterior-painting', 'pressure-washer-light-electric'),
  ('exterior-painting', 'pressure-washer-nozzle-set'),
  ('exterior-painting', 'primer'),
  ('exterior-painting', 'putty-knife-1in'),
  ('exterior-painting', 'putty-knife-3in'),
  ('exterior-painting', 'random-orbital-sander-5in'),
  ('exterior-painting', 'respirator-3pack'),
  ('exterior-painting', 'safety-glasses-1pair'),
  ('exterior-painting', 'sanding-pads-5in-120'),
  ('exterior-painting', 'sanding-pads-5in-220'),
  ('exterior-painting', 'sanding-pads-5in-80'),
  ('exterior-painting', 'sanding-sponge-120'),
  ('exterior-painting', 'sanding-sponge-80'),
  ('exterior-painting', 'sanding-sponge-fine'),
  ('exterior-painting', 'screwdriver-multi-bit-magnetic'),
  ('exterior-painting', 'sponge-cleaning-1'),
  ('exterior-painting', 'tarp-12x16'),
  ('exterior-painting', 'timer'),
  ('exterior-painting', 'utility-knife'),
  ('exterior-painting', 'water-hose-100ft'),
  ('exterior-painting', 'wire-brush-carbon-steel'),
  ('exterior-painting', 'wire-brush-stainless-steel'),
  ('exterior-painting', 'wood-filler-exterior-16oz'),
  ('exterior-painting', 'wood-filler-exterior-32oz'),
  ('exterior-painting', 'wood-filler-interior-32oz'),
  ('interior-carpentry', 'bar-clamp'),
  ('interior-carpentry', 'carpenter-pencils-1'),
  ('interior-carpentry', 'carpenter-pencils-6pack'),
  ('interior-carpentry', 'caulk-acrylic-latex-white-10oz'),
  ('interior-carpentry', 'caulk-exterior-clear-10oz'),
  ('interior-carpentry', 'caulk-exterior-white-10oz'),
  ('interior-carpentry', 'caulk-exterior-white-29oz'),
  ('interior-carpentry', 'caulk-gun-10oz'),
  ('interior-carpentry', 'caulk-gun-29oz'),
  ('interior-carpentry', 'caulk-polyurethane-white-10oz'),
  ('interior-carpentry', 'caulk-silicone-black-10oz'),
  ('interior-carpentry', 'caulk-silicone-clear-10oz'),
  ('interior-carpentry', 'caulk-silicone-white-10oz'),
  ('interior-carpentry', 'chalk-line'),
  ('interior-carpentry', 'circular-saw'),
  ('interior-carpentry', 'combination-square-12in'),
  ('interior-carpentry', 'contractor-trash-bags-32pack'),
  ('interior-carpentry', 'contractor-trash-bags-42gal-1'),
  ('interior-carpentry', 'contractor-trash-bags-42gal-10'),
  ('interior-carpentry', 'dewalt-60v-20v-charger'),
  ('interior-carpentry', 'dewalt-battery-20v-2ah'),
  ('interior-carpentry', 'dewalt-battery-20v-4ah'),
  ('interior-carpentry', 'dewalt-battery-60v-6ah'),
  ('interior-carpentry', 'diamond-drilling-kit'),
  ('interior-carpentry', 'digital-angle-finder'),
  ('interior-carpentry', 'door-shims'),
  ('interior-carpentry', 'extension-cord-100ft'),
  ('interior-carpentry', 'extension-cord-50ft'),
  ('interior-carpentry', 'face-mask-1pack'),
  ('interior-carpentry', 'finish-nailer-15ga'),
  ('interior-carpentry', 'finish-nailer-16ga'),
  ('interior-carpentry', 'finish-nailer-brad'),
  ('interior-carpentry', 'finish-nailer-pin'),
  ('interior-carpentry', 'framing-nailer'),
  ('interior-carpentry', 'glue-sticks-6-pack'),
  ('interior-carpentry', 'hammer-framing'),
  ('interior-carpentry', 'hammer-light'),
  ('interior-carpentry', 'hot-glue-gun'),
  ('interior-carpentry', 'impact-driver'),
  ('interior-carpentry', 'interior-door'),
  ('interior-carpentry', 'jigsaw'),
  ('interior-carpentry', 'ladder-ladder-16-ft'),
  ('interior-carpentry', 'ladder-ladder-6-ft'),
  ('interior-carpentry', 'level-12in'),
  ('interior-carpentry', 'level-level-24'),
  ('interior-carpentry', 'level-level-48'),
  ('interior-carpentry', 'level-level-72'),
  ('interior-carpentry', 'leveling-laser'),
  ('interior-carpentry', 'lumber-and-trim'),
  ('interior-carpentry', 'miter-clamp-kit'),
  ('interior-carpentry', 'miter-saw-12in'),
  ('interior-carpentry', 'nail-set'),
  ('interior-carpentry', 'nitrile-gloves-large-50'),
  ('interior-carpentry', 'nitrile-gloves-medium-50'),
  ('interior-carpentry', 'nitrile-gloves-one-size-10'),
  ('interior-carpentry', 'oscillating-multi-tool'),
  ('interior-carpentry', 'pocket-hole-jig'),
  ('interior-carpentry', 'pocket-screw-1-1-4in-coarse-100'),
  ('interior-carpentry', 'portable-work-bench'),
  ('interior-carpentry', 'power-drill'),
  ('interior-carpentry', 'ppe-ear-plugs-disp-10pack'),
  ('interior-carpentry', 'ppe-ear-plugs-disp-1pack'),
  ('interior-carpentry', 'ppe-ear-plugs-disp-2pack'),
  ('interior-carpentry', 'ppe-gloves-large'),
  ('interior-carpentry', 'ppe-gloves-medium'),
  ('interior-carpentry', 'ppe-gloves-small'),
  ('interior-carpentry', 'ppe-gloves-xl'),
  ('interior-carpentry', 'quick-clamp-12in'),
  ('interior-carpentry', 'respirator-3pack'),
  ('interior-carpentry', 'rotary-hammer'),
  ('interior-carpentry', 'router'),
  ('interior-carpentry', 'safety-glasses-1pair'),
  ('interior-carpentry', 'sanding-sponge-120'),
  ('interior-carpentry', 'sanding-sponge-80'),
  ('interior-carpentry', 'sanding-sponge-fine'),
  ('interior-carpentry', 'screwdriver-bit-set'),
  ('interior-carpentry', 'screwdriver-multi-bit-magnetic'),
  ('interior-carpentry', 'shop-vac-10gal'),
  ('interior-carpentry', 'shop-vac-16gal'),
  ('interior-carpentry', 'speed-square-12in'),
  ('interior-carpentry', 'speed-square-7in'),
  ('interior-carpentry', 'stud-finder'),
  ('interior-carpentry', 'table-saw-sawstop-10in'),
  ('interior-carpentry', 'tape-measure-tape-measure-100-ft'),
  ('interior-carpentry', 'tape-measure-tape-measure-25-ft'),
  ('interior-carpentry', 'track-saw-8ft'),
  ('interior-carpentry', 'trim-puller'),
  ('interior-carpentry', 'utility-knife'),
  ('interior-carpentry', 'wood-chisel-set'),
  ('interior-carpentry', 'wood-filler-exterior-16oz'),
  ('interior-carpentry', 'wood-filler-exterior-32oz'),
  ('interior-carpentry', 'wood-filler-interior-32oz'),
  ('interior-carpentry', 'wood-glue-16oz'),
  ('interior-carpentry', 'wood-glue-4oz'),
  ('log-splitting-firewood', 'bar-and-chain-oil-32oz'),
  ('log-splitting-firewood', 'chainsaw-chaps'),
  ('log-splitting-firewood', 'dewalt-60v-20v-charger'),
  ('log-splitting-firewood', 'dewalt-battery-20v-2ah'),
  ('log-splitting-firewood', 'dewalt-battery-20v-4ah'),
  ('log-splitting-firewood', 'dewalt-battery-60v-6ah'),
  ('log-splitting-firewood', 'drop-cloth-12x15'),
  ('log-splitting-firewood', 'drop-cloth-9x12'),
  ('log-splitting-firewood', 'firewood'),
  ('log-splitting-firewood', 'log-tongs'),
  ('log-splitting-firewood', 'mat-fuel-gasoline-octane-87'),
  ('log-splitting-firewood', 'ppe-ear-plugs-disp-10pack'),
  ('log-splitting-firewood', 'ppe-ear-plugs-disp-1pack'),
  ('log-splitting-firewood', 'ppe-ear-plugs-disp-2pack'),
  ('log-splitting-firewood', 'ppe-gloves-large'),
  ('log-splitting-firewood', 'ppe-gloves-medium'),
  ('log-splitting-firewood', 'ppe-gloves-small'),
  ('log-splitting-firewood', 'ppe-gloves-xl'),
  ('log-splitting-firewood', 'push-broom'),
  ('log-splitting-firewood', 'safety-glasses-1pair'),
  ('log-splitting-firewood', 'tool-chainsaw-16-batt-dccs670'),
  ('log-splitting-firewood', 'tool-chainsaw-20-in-gasoline'),
  ('log-splitting-firewood', 'tool-log-splitter-40t-countyline-tsc'),
  ('log-splitting-firewood', 'wheelbarrow');

CREATE TEMP TABLE IF NOT EXISTS pp_match_synonym (
  from_key text PRIMARY KEY,
  to_key text NOT NULL
);
TRUNCATE pp_match_synonym;
INSERT INTO pp_match_synonym (from_key, to_key) VALUES
  ('drill-driver', 'power-drill'),
  ('tile-thinset-mortar', 'thinset-mortar-50lb'),
  ('membrane-thinset', 'thinset-mortar-50lb'),
  ('cement-backer-board', 'cement-board'),
  ('tile-nippers', 'tile-nipper'),
  ('grouting-sponges', 'sponge-grouting-3pack'),
  ('silicon-caulk', 'caulk-silicone-clear-10oz'),
  ('silicone-caulk', 'caulk-silicone-clear-10oz'),
  ('painters-caulk', 'caulk-acrylic-latex-white-10oz'),
  ('painter-s-multi-tool', 'painters-multi-tool'),
  ('trash-bags', 'contractor-trash-bags-42gal-10'),
  ('floor-grout', 'grout'),
  ('laser-level', 'leveling-laser'),
  ('push-broom', 'broom-dustpan'),
  ('dust-mask-respirator', 'face-mask-1pack'),
  ('hearing-protection', 'ppe-ear-plugs-disp-2pack'),
  ('backer-board-screws', 'cement-board-screw-1-1-4-750');

CREATE OR REPLACE FUNCTION pg_temp.pp_match_library(p_term_key text)
RETURNS TABLE (library_id text, item_name text, category text, kind text)
LANGUAGE plpgsql
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tool_variations v WHERE v.public_key = p_term_key) THEN
    RETURN QUERY
    SELECT v.id::text, v.name, COALESCE(t.category, 'Other'), 'tool'
    FROM public.tool_variations v
    JOIN public.tools t ON t.id = v.core_item_id
    WHERE v.public_key = p_term_key;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.materials_variants v WHERE v.public_key = p_term_key) THEN
    RETURN QUERY
    SELECT v.id::text, v.name, COALESCE(m.category, 'Consumables'), 'material'
    FROM public.materials_variants v
    JOIN public.materials m ON m.id = v.material_id
    WHERE v.public_key = p_term_key;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM public.tools t WHERE t.public_key = p_term_key) THEN
    RETURN QUERY
    SELECT t.id::text, t.name, COALESCE(t.category, 'Other'), 'tool'
    FROM public.tools t
    WHERE t.public_key = p_term_key;
    RETURN;
  END IF;

  RETURN QUERY
  SELECT m.id::text, m.name, COALESCE(m.category, 'Consumables'), 'material'
  FROM public.materials m
  WHERE m.public_key = p_term_key;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.pp_match_entry(p_term_key text, p_entry_id text)
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_lib record;
BEGIN
  SELECT * INTO v_lib FROM pg_temp.pp_match_library(p_term_key);
  IF v_lib.library_id IS NULL THEN
    RAISE EXCEPTION 'No Project Partner library row for %', p_term_key;
  END IF;
  RETURN jsonb_build_object(
    'id', p_entry_id,
    'name', v_lib.item_name,
    'library_id', v_lib.library_id,
    'description', '',
    'category', v_lib.category,
    'alternates', '',
    'quantity', 1
  );
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.pp_match_expand(p_family text, p_term_key text)
RETURNS text[]
LANGUAGE plpgsql
AS $$
DECLARE
  v_key text := COALESCE((SELECT s.to_key FROM pp_match_synonym s WHERE s.from_key = p_term_key), p_term_key);
  v_keys text[];
BEGIN
  IF p_family = 'log-splitting-firewood' AND p_term_key = 'push-broom' THEN
    v_key := 'push-broom';
  END IF;

  IF EXISTS (SELECT 1 FROM pp_match_allowed a WHERE a.family_key = p_family AND a.term_key = v_key) THEN
    RETURN ARRAY[v_key];
  END IF;

  SELECT array_agg(a.term_key ORDER BY a.term_key) INTO v_keys
  FROM pp_match_allowed a
  WHERE a.family_key = p_family
    AND (
      a.term_key IN (
        SELECT v.public_key FROM public.tools t
        JOIN public.tool_variations v ON v.core_item_id = t.id
        WHERE t.public_key = v_key
      )
      OR a.term_key IN (
        SELECT v.public_key FROM public.materials m
        JOIN public.materials_variants v ON v.material_id = m.id
        WHERE m.public_key = v_key
      )
    );
  RETURN COALESCE(v_keys, ARRAY[]::text[]);
END;
$$;

DO $$
DECLARE
  v_family text;
  v_root uuid;
  v_rev uuid;
  v_phase uuid;
  v_op uuid;
  v_step uuid;
  v_count integer;
BEGIN
  FOREACH v_family IN ARRAY ARRAY['tile-flooring', 'tile-backsplash', 'tile-shower', 'interior-painting', 'exterior-painting', 'interior-carpentry', 'log-splitting-firewood']
  LOOP
    SELECT p.id INTO v_root
    FROM public.projects p
    WHERE p.public_key = v_family AND p.parent_project_id IS NULL;
    IF v_root IS NULL THEN
      RAISE EXCEPTION 'Family root % not found', v_family;
    END IF;
    v_rev := COALESCE(public.vocab_family_current(v_root), v_root);

    SELECT count(*) INTO v_count FROM public.project_phases ph WHERE ph.project_id = v_rev;
    IF v_count = 0 THEN
      v_phase := gen_random_uuid();
      INSERT INTO public.project_phases (id, project_id, name, structure_key, position_rule, position_value, is_standard, is_linked)
      VALUES (v_phase, v_rev, 'Work', 'pp-match-work', 'nth', 1, false, false);
      v_op := gen_random_uuid();
      INSERT INTO public.phase_operations (id, phase_id, operation_name, structure_key, display_order, flow_type)
      VALUES (v_op, v_phase, 'Complete the work', 'pp-match-work-op', 1, 'prime');
      INSERT INTO public.operation_steps (id, operation_id, step_title, structure_key, display_order, flow_type, step_type, number_of_workers, skill_level, tools, materials)
      VALUES (gen_random_uuid(), v_op, 'Use the project tools and materials', 'pp-match-work-step', 1, 'prime', 'prime', 1, 'Intermediate', '[]'::jsonb, '[]'::jsonb);
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.project_phases ph
      JOIN public.phase_operations op ON op.phase_id = ph.id
      JOIN public.operation_steps s ON s.operation_id = op.id
      WHERE ph.project_id = v_rev
        AND ph.is_standard IS NOT TRUE
        AND ph.is_linked IS NOT TRUE
        AND ph.source_phase_id IS NULL
        AND s.step_title NOT ILIKE '%holding%'
        AND s.structure_key IS DISTINCT FROM 'toolio-catalog-holding'
    ) THEN
      SELECT ph.id INTO v_phase
      FROM public.project_phases ph
      WHERE ph.project_id = v_rev
        AND ph.is_standard IS NOT TRUE
        AND ph.is_linked IS NOT TRUE
        AND ph.source_phase_id IS NULL
      ORDER BY ph.created_at, ph.id
      LIMIT 1;
      IF v_phase IS NULL THEN
        RAISE EXCEPTION 'Family % has no owned phase for a work step', v_family;
      END IF;
      IF NOT EXISTS (
        SELECT 1
        FROM public.phase_operations op
        JOIN public.operation_steps s ON s.operation_id = op.id
        WHERE op.phase_id = v_phase AND s.structure_key = 'pp-match-owned-step'
      ) THEN
        v_op := gen_random_uuid();
        INSERT INTO public.phase_operations (id, phase_id, operation_name, structure_key, display_order, flow_type)
        VALUES (v_op, v_phase, 'Complete the owned work', 'pp-match-owned-op', 1, 'prime');
        INSERT INTO public.operation_steps (id, operation_id, step_title, structure_key, display_order, flow_type, step_type, number_of_workers, skill_level, tools, materials)
        VALUES (gen_random_uuid(), v_op, 'Use the project tools and materials', 'pp-match-owned-step', 1, 'prime', 'prime', 1, 'Intermediate', '[]'::jsonb, '[]'::jsonb);
      END IF;
    END IF;
  END LOOP;
END;
$$;

DO $$
DECLARE
  v_step record;
  v_family text;
  v_families text[];
  v_entry jsonb;
  v_lib record;
  v_expanded text[];
  v_key text;
  v_tools jsonb;
  v_materials jsonb;
  v_seen text[];
  v_kind text;
BEGIN
  FOR v_step IN
    SELECT DISTINCT s.id, s.tools, s.materials, s.structure_key, s.step_title
    FROM public.projects root
    JOIN public.projects rev ON rev.id = COALESCE(public.vocab_family_current(root.id), root.id)
    JOIN public.project_phases ph ON ph.project_id = rev.id
    JOIN public.phase_operations op ON op.phase_id = COALESCE(ph.source_phase_id, ph.id)
    JOIN public.operation_steps s ON s.operation_id = op.id
    WHERE root.public_key IN (SELECT DISTINCT family_key FROM pp_match_allowed)
      AND root.parent_project_id IS NULL
  LOOP
    SELECT array_agg(DISTINCT root.public_key) INTO v_families
    FROM public.projects root
    JOIN public.projects rev ON rev.id = COALESCE(public.vocab_family_current(root.id), root.id)
    JOIN public.project_phases ph ON ph.project_id = rev.id
    JOIN public.phase_operations op ON op.phase_id = COALESCE(ph.source_phase_id, ph.id)
    WHERE root.public_key IN (SELECT DISTINCT family_key FROM pp_match_allowed)
      AND root.parent_project_id IS NULL
      AND op.id = (SELECT operation_id FROM public.operation_steps WHERE id = v_step.id);

    IF v_step.step_title ILIKE '%holding%' OR v_step.structure_key = 'toolio-catalog-holding' THEN
      UPDATE public.operation_steps SET tools = '[]'::jsonb, materials = '[]'::jsonb WHERE id = v_step.id;
      CONTINUE;
    END IF;

    v_tools := '[]'::jsonb;
    v_materials := '[]'::jsonb;
    v_seen := ARRAY[]::text[];

    FOR v_kind, v_entry IN
      SELECT 'tool', e.value FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_step.tools) = 'array' THEN v_step.tools ELSE '[]'::jsonb END) e
      UNION ALL
      SELECT 'material', e.value FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_step.materials) = 'array' THEN v_step.materials ELSE '[]'::jsonb END) e
    LOOP
      SELECT * INTO v_lib FROM public.vocab_library_term(v_entry->>'library_id');
      IF v_lib.term_key IS NULL THEN
        CONTINUE;
      END IF;
      v_expanded := ARRAY[]::text[];
      FOREACH v_family IN ARRAY v_families LOOP
        v_expanded := v_expanded || pg_temp.pp_match_expand(v_family, v_lib.term_key);
      END LOOP;
      SELECT array_agg(DISTINCT x) INTO v_expanded FROM unnest(v_expanded) x
      WHERE NOT EXISTS (
        SELECT 1 FROM unnest(v_families) f
        WHERE NOT EXISTS (SELECT 1 FROM pp_match_allowed a WHERE a.family_key = f AND a.term_key = x)
      );
      IF v_expanded IS NULL THEN
        CONTINUE;
      END IF;
      FOREACH v_key IN ARRAY v_expanded LOOP
        IF v_key = ANY (v_seen) THEN
          CONTINUE;
        END IF;
        v_seen := v_seen || v_key;
        SELECT * INTO v_lib FROM pg_temp.pp_match_library(v_key);
        IF v_lib.kind = 'material' THEN
          v_materials := v_materials || jsonb_build_array(pg_temp.pp_match_entry(v_key, COALESCE(v_entry->>'id', v_step.structure_key) || '-' || v_key));
        ELSE
          v_tools := v_tools || jsonb_build_array(pg_temp.pp_match_entry(v_key, COALESCE(v_entry->>'id', v_step.structure_key) || '-' || v_key));
        END IF;
      END LOOP;
    END LOOP;

    UPDATE public.operation_steps SET tools = v_tools, materials = v_materials WHERE id = v_step.id;
  END LOOP;
END;
$$;

DO $$
DECLARE
  v_family text;
  v_root uuid;
  v_rev uuid;
  v_step uuid;
  v_key text;
  v_lib record;
  v_tools jsonb;
  v_materials jsonb;
BEGIN
  FOR v_family IN SELECT DISTINCT family_key FROM pp_match_allowed LOOP
    SELECT p.id INTO v_root FROM public.projects p WHERE p.public_key = v_family AND p.parent_project_id IS NULL;
    v_rev := COALESCE(public.vocab_family_current(v_root), v_root);

    SELECT s.id INTO v_step
    FROM public.project_phases ph
    JOIN public.phase_operations op ON op.phase_id = ph.id
    JOIN public.operation_steps s ON s.operation_id = op.id
    WHERE ph.project_id = v_rev
      AND ph.is_standard IS NOT TRUE
      AND ph.is_linked IS NOT TRUE
      AND ph.source_phase_id IS NULL
      AND s.step_title NOT ILIKE '%holding%'
      AND s.structure_key IS DISTINCT FROM 'toolio-catalog-holding'
    ORDER BY ph.position_value NULLS LAST, op.display_order, s.display_order, s.id
    LIMIT 1;

    IF v_step IS NULL THEN
      RAISE EXCEPTION 'Family % has no owned work step for missing products', v_family;
    END IF;

    SELECT COALESCE(s.tools, '[]'::jsonb), COALESCE(s.materials, '[]'::jsonb)
      INTO v_tools, v_materials
    FROM public.operation_steps s WHERE s.id = v_step;

    FOR v_key IN
      SELECT a.term_key
      FROM pp_match_allowed a
      WHERE a.family_key = v_family
        AND NOT EXISTS (
          SELECT 1
          FROM public.project_phases ph
          JOIN public.phase_operations op ON op.phase_id = COALESCE(ph.source_phase_id, ph.id)
          JOIN public.operation_steps s ON s.operation_id = op.id
          CROSS JOIN LATERAL jsonb_array_elements(
            (CASE WHEN jsonb_typeof(s.tools) = 'array' THEN s.tools ELSE '[]'::jsonb END)
            || (CASE WHEN jsonb_typeof(s.materials) = 'array' THEN s.materials ELSE '[]'::jsonb END)
          ) e
          CROSS JOIN LATERAL public.vocab_library_term(e.value->>'library_id') lib
          WHERE ph.project_id = v_rev
            AND lib.term_key = a.term_key
            AND s.step_title NOT ILIKE '%holding%'
            AND s.structure_key IS DISTINCT FROM 'toolio-catalog-holding'
        )
    LOOP
      SELECT * INTO v_lib FROM pg_temp.pp_match_library(v_key);
      IF v_lib.kind = 'material' THEN
        v_materials := v_materials || jsonb_build_array(pg_temp.pp_match_entry(v_key, 'pp-match-' || v_family || '-' || v_key));
      ELSE
        v_tools := v_tools || jsonb_build_array(pg_temp.pp_match_entry(v_key, 'pp-match-' || v_family || '-' || v_key));
      END IF;
    END LOOP;

    UPDATE public.operation_steps SET tools = v_tools, materials = v_materials WHERE id = v_step;
  END LOOP;
END;
$$;

DO $$
DECLARE
  v_root uuid;
  v_rev uuid;
  v_family text;
BEGIN
  DELETE FROM public.operation_steps s
  WHERE (s.structure_key = 'toolio-catalog-holding' OR s.step_title ILIKE 'Toolio catalog holding')
    AND s.operation_id IN (
      SELECT op.id
      FROM public.phase_operations op
      JOIN public.project_phases ph ON ph.id = op.phase_id
      WHERE ph.project_id IN (
        SELECT COALESCE(public.vocab_family_current(p.id), p.id)
        FROM public.projects p
        WHERE p.public_key IN (SELECT DISTINCT family_key FROM pp_match_allowed)
          AND p.parent_project_id IS NULL
      )
      OR ph.id IN (
        SELECT ph2.source_phase_id
        FROM public.project_phases ph2
        WHERE ph2.source_phase_id IS NOT NULL
          AND ph2.project_id IN (
            SELECT COALESCE(public.vocab_family_current(p.id), p.id)
            FROM public.projects p
            WHERE p.public_key IN (SELECT DISTINCT family_key FROM pp_match_allowed)
              AND p.parent_project_id IS NULL
          )
      )
    );

  DELETE FROM public.phase_operations op
  WHERE (op.structure_key = 'toolio-catalog-holding' OR op.operation_name ILIKE 'Toolio catalog holding')
    AND NOT EXISTS (SELECT 1 FROM public.operation_steps s WHERE s.operation_id = op.id);

  FOR v_family IN SELECT DISTINCT family_key FROM pp_match_allowed LOOP
    SELECT p.id INTO v_root FROM public.projects p WHERE p.public_key = v_family AND p.parent_project_id IS NULL;
    v_rev := COALESCE(public.vocab_family_current(v_root), v_root);
    PERFORM public.vocab_rebuild_family_tools(v_root);
    PERFORM public.vocab_record_structure_gaps(v_family);
    UPDATE public.projects
    SET phases = public.rebuild_phases_json_from_project_phases_internal(v_rev)
    WHERE id = v_rev;
    IF v_rev IS DISTINCT FROM v_root THEN
      UPDATE public.projects
      SET phases = public.rebuild_phases_json_from_project_phases_internal(v_root)
      WHERE id = v_root;
    END IF;
  END LOOP;
END;
$$;

DROP TABLE IF EXISTS pp_match_allowed;
DROP TABLE IF EXISTS pp_match_synonym;
