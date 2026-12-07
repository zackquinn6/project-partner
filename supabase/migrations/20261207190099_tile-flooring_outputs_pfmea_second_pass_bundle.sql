-- Tile Flooring Installation outputs + PFMEA quality second pass.
-- Pass A: quantified process outputs (duplicates consolidated, QC catalog methods).
-- Pass B: 1:1 PFMEA requirements mirrored from outputs + FM chains + High actions.
-- ASCII only. No em dashes. Project 373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0.

-- ##########################################################################
-- FROM 20261207190000_tile-flooring_step3_output_limits.sql
-- ##########################################################################

-- Step 3 second pass: quantified process outputs for Tile Flooring owned steps.
-- Consolidates duplicate outputs; QC outputs lead with Quality Control Methods catalog names.

DO $migration$
DECLARE
  v_project_id uuid;
  v_updated integer := 0;
  v_bad text;
  r record;
BEGIN
  SELECT id INTO v_project_id
  FROM public.projects
  WHERE id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid OR public_key = 'tile-flooring'
  ORDER BY CASE WHEN id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid THEN 0 ELSE 1 END
  LIMIT 1;
  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Tile Flooring Installation root project not found.';
  END IF;

  FOR r IN SELECT * FROM (VALUES
    ('17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, '[{"description":"The full tile area is free of dust, oil, curing compound, loose paint, and adhesive residue; a wipe glove shows no transfer before mortar.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-m1a","name":"Subfloor clean and bondable","requirement":"The full tile area is free of dust, oil, curing compound, loose paint, and adhesive residue; a wipe glove shows no transfer before mortar.","qualityChecks":"Visual inspection: walk 100% of the field under bright light; reject any bond breaker patch larger than a coin. Wipe test at 4 corners plus center."},{"description":"With any tile edge >=15 in: variation <=1/8 in in 10 ft and <=1/16 in in 2 ft. With all edges <15 in: <=1/4 in in 10 ft and <=1/16 in in 1 ft. Record measured max gaps.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"ANSI A108.02 / TCNA Handbook flatness for tile size","id":"out-ci-flat","name":"Substrate flatness within tile limit","requirement":"With any tile edge >=15 in: variation <=1/8 in in 10 ft and <=1/16 in in 2 ft. With all edges <15 in: <=1/4 in in 10 ft and <=1/16 in in 1 ft. Record measured max gaps.","qualityChecks":"Dimensional / flatness measurement: 8 ft or longer straightedge on a 10 ft grid plus doorways; log gap with feeler gauge or marked shim; sample every bay and each change of plane."},{"description":"Substrate category (wood / concrete) and the moisture test result required by the membrane or mortar data sheet are written on the run record before underlayment starts.","type":"none","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-m1c","name":"Substrate type and moisture recorded","requirement":"Substrate category (wood / concrete) and the moisture test result required by the membrane or mortar data sheet are written on the run record before underlayment starts.","qualityChecks":"Sample / frequency check: one moisture reading per room (or per slab pour) when the product sheet requires RH/MVER; attach the selected limit and measured value to the plan."},{"description":"No soft, rotten, or bounce-failed panels remain; moisture is at or below the selected product-sheet limit for the underlayment path chosen.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-ci-moist","name":"Substrate sound and dry enough","requirement":"No soft, rotten, or bounce-failed panels remain; moisture is at or below the selected product-sheet limit for the underlayment path chosen.","qualityChecks":"Short functional check: heel-drop / bounce walk on 2 ft grid; mark and quarantine soft spots. Confirm recorded moisture <= selected sheet limit before cover."}]'::jsonb),
    ('d6b793a9-f226-458b-ad2e-51e9ac73e875'::uuid, '[{"description":"Mortar is mixed at the published water:powder ratio, slaked the published minutes, and remixed with no liquid added after slake; pot life clock starts at first mix.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-m2a","name":"Mortar mixed to data sheet ratio","requirement":"Mortar is mixed at the published water:powder ratio, slaked the published minutes, and remixed with no liquid added after slake; pot life clock starts at first mix.","qualityChecks":"Sample / frequency check: weigh or measure water for every bag; reject any batch that receives water after slake or exceeds pot life."},{"description":"Mortar is combed at the membrane-specified notch over no more area than can be embedded inside the published open time; ridges stand without skinning.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-m2b","name":"Combed mortar wet and ready","requirement":"Mortar is combed at the membrane-specified notch over no more area than can be embedded inside the published open time; ridges stand without skinning.","qualityChecks":"Visual inspection: fingertip on ridge tops every 10 sq ft; if skinning started, scrape and recomb fresh mortar before placing sheet."},{"description":"Before accepting the sheet, dry coverage under a test lift is >=80% with ridges collapsed into the fleece and no void larger than 2 sq in.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"Membrane manufacturer + ANSI A108.5 contact intent","id":"out-tm-cov","name":"Membrane thinset coverage ready","requirement":"Before accepting the sheet, dry coverage under a test lift is >=80% with ridges collapsed into the fleece and no void larger than 2 sq in.","qualityChecks":"Sample / frequency check: lift a 1 sq ft corner after embed on the first sheet and again every 50 sq ft; photograph contact face."}]'::jsonb),
    ('1fa3c0bd-cf6f-4712-9bc8-121edebe676d'::uuid, '[{"description":"Fleece contact is continuous across the field (>=80% transfer on lift checks); seam overlaps or bands meet the printed width; corners and penetrations match the printed detail with no voids under the sheet.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-mem-bond","name":"Membrane bonded with sealed seams","requirement":"Fleece contact is continuous across the field (>=80% transfer on lift checks); seam overlaps or bands meet the printed width; corners and penetrations match the printed detail with no voids under the sheet.","qualityChecks":"Sample / frequency check: lift check first sheet + every 50 sq ft; measure seam overlap at 3 seams per room against the print; probe corners with a blunt tool for hollow spots."}]'::jsonb),
    ('90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid, '[{"description":"Panels are dry-laid full sheets first; no perimeter or field strip is narrower than 2 in unless the panel print allows a smaller minimum; cuts fit without forcing.","type":"none","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-b1a","name":"Panels cut and dry-laid to plan","requirement":"Panels are dry-laid full sheets first; no perimeter or field strip is narrower than 2 in unless the panel print allows a smaller minimum; cuts fit without forcing.","qualityChecks":"Dimensional / flatness measurement: tape every cut strip at walls and openings; reject any strip <2 in (or the print minimum if stricter)."},{"description":"Panel-to-panel and panel-to-wall gaps equal the selected print value (typically 1/8 in) within +/-1/32 in along every joint measured.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-b1b","name":"Edge and field gaps set","requirement":"Panel-to-panel and panel-to-wall gaps equal the selected print value (typically 1/8 in) within +/-1/32 in along every joint measured.","qualityChecks":"Dimensional / flatness measurement: check gaps with a 1/8 in spacer or feeler at mid-span of each joint and at corners."},{"description":"Backer end joints are offset >=16 in from subfloor end joints (or one full joist bay) so fasteners do not stack on the same unsupported line.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-b1-stag","name":"Backer joints staggered off subfloor","requirement":"Backer end joints are offset >=16 in from subfloor end joints (or one full joist bay) so fasteners do not stack on the same unsupported line.","qualityChecks":"Visual inspection: mark subfloor joints before setting backer; verify offset at every backer end joint before fastening."}]'::jsonb),
    ('5068e3a2-862e-4aff-a649-f1422bd55a04'::uuid, '[{"description":"Fastener type, field spacing, and edge distance match the panel print; heads are flush and not broken through the face; missing fasteners = 0 in a sampled 4 sq ft patch.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-b2a","name":"Fastener grid complete","requirement":"Fastener type, field spacing, and edge distance match the panel print; heads are flush and not broken through the face; missing fasteners = 0 in a sampled 4 sq ft patch.","qualityChecks":"Sample / frequency check: count fasteners in one 2 ft x 2 ft patch per panel against the printed schedule; reject any under-count or proud/broken head."},{"description":"Fastened backer meets the same flatness limit as the substrate for the tile size (1/8 in in 10 ft and 1/16 in in 2 ft when any tile edge >=15 in; otherwise 1/4 in in 10 ft and 1/16 in in 1 ft).","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-b2b","name":"Panel plane ready for tile","requirement":"Fastened backer meets the same flatness limit as the substrate for the tile size (1/8 in in 10 ft and 1/16 in in 2 ft when any tile edge >=15 in; otherwise 1/4 in in 10 ft and 1/16 in in 1 ft).","qualityChecks":"Dimensional / flatness measurement: straightedge across panel centers and seams after fastening; log max gap."}]'::jsonb),
    ('5c1f80b0-1f80-4bd9-bcab-1c5d4d82f5b0'::uuid, '[{"description":"Every panel joint carries alkali-resistant tape centered on the joint, fully embedded in polymer-modified mortar, continuous end-to-end with no skipped gaps.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-tb-seal","name":"Backer seams taped continuous","requirement":"Every panel joint carries alkali-resistant tape centered on the joint, fully embedded in polymer-modified mortar, continuous end-to-end with no skipped gaps.","qualityChecks":"Visual inspection: inspect 100% of seam length; reject any un-taped segment longer than 1 in or tape not centered +/-1/2 in on the joint."},{"description":"Embedded seams are feathered flush; a 2 ft straightedge across the seam shows <=1/32 in shoulder relative to the panel face.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-b3b","name":"Seam plane flush with panel","requirement":"Embedded seams are feathered flush; a 2 ft straightedge across the seam shows <=1/32 in shoulder relative to the panel face.","qualityChecks":"Dimensional / flatness measurement: straightedge across 3 seams per room; feeler-gauge any shoulder; skim high spots before tile."}]'::jsonb),
    ('3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid, '[{"description":"Start line and cut sizes are chalked so first-seen walls get cuts >= half tile (or the stricter plan minimum); selected joint width and EJ171 soft-joint lines are marked on the substrate.","type":"none","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-i1a","name":"Balanced cut plan on floor","requirement":"Start line and cut sizes are chalked so first-seen walls get cuts >= half tile (or the stricter plan minimum); selected joint width and EJ171 soft-joint lines are marked on the substrate.","qualityChecks":"Dimensional / flatness measurement: dry-lay one full row with spacers; measure both end cuts; rewrite start line if either cut is under the half-tile / plan minimum."},{"description":"Primary and secondary reference lines are square within 1/8 in over 10 ft and parallel to the wall the room is read from within 1/8 in over 10 ft.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-i1b","name":"Square reference lines snapped","requirement":"Primary and secondary reference lines are square within 1/8 in over 10 ft and parallel to the wall the room is read from within 1/8 in over 10 ft.","qualityChecks":"Dimensional / flatness measurement: 3-4-5 or laser square check at the origin; measure offset from the read wall at 0 and 10 ft."},{"description":"Every planned perimeter cut on a first-seen wall is >= half a tile in the short dimension, or meets the recorded layout minimum when that minimum is stricter.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-lay-cut","name":"Perimeter cuts meet half-tile min","requirement":"Every planned perimeter cut on a first-seen wall is >= half a tile in the short dimension, or meets the recorded layout minimum when that minimum is stricter.","qualityChecks":"Dimensional / flatness measurement: list cut sizes on the layout sketch; verify each first-seen wall cut before mortar."}]'::jsonb),
    ('1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, '[{"description":"Every cut piece dry-fits in its location at the planned joint width (+/-1/16 in) without springing the neighboring tiles.","type":"none","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-i2a","name":"Cuts dry-fit at joint width","requirement":"Every cut piece dry-fits in its location at the planned joint width (+/-1/16 in) without springing the neighboring tiles.","qualityChecks":"Sample / frequency check: dry-fit 100% of show-wall cuts and every L-cut / notch before setting that piece."},{"description":"On show edges, glaze chips are smaller than the planned grout joint width and no chip catches a fingernail beyond that width; no through-crack in the piece.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-i2-chip","name":"Cut edges within joint hide","requirement":"On show edges, glaze chips are smaller than the planned grout joint width and no chip catches a fingernail beyond that width; no through-crack in the piece.","qualityChecks":"Visual inspection: raking light on every show cut; fingernail pass along the cut edge; reject or recut pieces that catch beyond joint width."},{"description":"Cut length and width are within 1/32 in of the layout mark for that piece.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-i2-fit","name":"Cut matches layout mark","requirement":"Cut length and width are within 1/32 in of the layout mark for that piece.","qualityChecks":"Dimensional / flatness measurement: tape every cut against the mark before dry-fit; recut if outside 1/32 in."}]'::jsonb),
    ('4738a5a5-8caf-4185-afa6-b8e6711e005b'::uuid, '[{"description":"Mortar is mixed at the data sheet ratio, slaked the published time, remixed, and used within pot life with no liquid added after slake.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-i3a","name":"Mortar mixed and slaked to spec","requirement":"Mortar is mixed at the data sheet ratio, slaked the published time, remixed, and used within pot life with no liquid added after slake.","qualityChecks":"Sample / frequency check: verify water measure every bag; discard any batch that skins in the bucket or exceeds pot life."},{"description":"Average mortar contact >=80% on interior dry floors and >=95% in wet areas; >=85% within any single square foot; no void >2 sq in; corners and edges fully supported.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"ANSI A108.5","id":"out-ts-cov","name":"Mortar contact area proven","requirement":"Average mortar contact >=80% on interior dry floors and >=95% in wet areas; >=85% within any single square foot; no void >2 sq in; corners and edges fully supported.","qualityChecks":"Sample / frequency check: lift the first tile of every batch and one additional tile per 50 sq ft; photograph the back; reset with fresh mortar if below limit."},{"description":"Mortar class matches the tile and substrate: LHT / ANSI A118.15 (or manufacturer equivalent) when any edge is >15 in; otherwise the class named for the tile on the bag.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-ts-class","name":"Mortar class matched to tile","requirement":"Mortar class matches the tile and substrate: LHT / ANSI A118.15 (or manufacturer equivalent) when any edge is >15 in; otherwise the class named for the tile on the bag.","qualityChecks":"Visual inspection: confirm bag ANSI designation against tile size before first mix; quarantine wrong class bags from the set area."}]'::jsonb),
    ('876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid, '[{"description":"Joint width equals the planned spacer size within +/-1/16 in, never below 1/16 in; for running bond with any side >15 in, offset is <=33% unless the tile manufacturer allows more.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-i4a","name":"Tile set to layout and joints","requirement":"Joint width equals the planned spacer size within +/-1/16 in, never below 1/16 in; for running bond with any side >15 in, offset is <=33% unless the tile manufacturer allows more.","qualityChecks":"Dimensional / flatness measurement: measure 5 joints per 50 sq ft with a tape; verify offset on every other row for large-format running bond."},{"description":"Lippage <=1/32 in plus measured tile warpage for joints from 1/16 in up to <1/4 in; <=1/16 in plus warpage for joints >=1/4 in. Correct while mortar is plastic.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"ANSI A108.02","id":"out-pl-lip","name":"Lippage inside limit while plastic","requirement":"Lippage <=1/32 in plus measured tile warpage for joints from 1/16 in up to <1/4 in; <=1/16 in plus warpage for joints >=1/4 in. Correct while mortar is plastic.","qualityChecks":"Dimensional / flatness measurement: fingertip and straightedge on shared edges every 10-15 tiles; measure warpage on a dry tile from the lot before judging."},{"description":"Every marked EJ171 perimeter and field movement joint is free of thinset for the full joint width and continues as a soft joint through the set field.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"TCNA EJ171","id":"out-pl-ej","name":"EJ171 joints left open in bed","requirement":"Every marked EJ171 perimeter and field movement joint is free of thinset for the full joint width and continues as a soft joint through the set field.","qualityChecks":"Visual inspection: inspect 100% of marked soft-joint lines after setting; scrape any bridging thinset before cure."}]'::jsonb),
    ('373adcbf-0a8c-42e9-9bcb-a5c100000005'::uuid, '[{"description":"Every shared edge in the Professional field carries clips at the spacing printed on the clip pack for this tile size; missing clip count = 0 on inspected edges.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-cl1a","name":"Clips seated on shared edges","requirement":"Every shared edge in the Professional field carries clips at the spacing printed on the clip pack for this tile size; missing clip count = 0 on inspected edges.","qualityChecks":"Sample / frequency check: count clips on 10 consecutive shared edges per 50 sq ft against the pack spacing."},{"description":"After tension, lippage between clipped neighbors is <=1/32 in plus measured tile warpage for joints <1/4 in.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-cl1b","name":"Adjacent faces flush under tension","requirement":"After tension, lippage between clipped neighbors is <=1/32 in plus measured tile warpage for joints <1/4 in.","qualityChecks":"Dimensional / flatness measurement: check every clipped edge before mortar skins; re-tension or reset tiles that exceed the limit."},{"description":"After tension, joint width equals the planned spacer size within +/-1/16 in along clipped edges.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-cl1c","name":"Joint width held after tension","requirement":"After tension, joint width equals the planned spacer size within +/-1/16 in along clipped edges.","qualityChecks":"Dimensional / flatness measurement: measure 5 clipped joints per 50 sq ft after tension; release and reset if squeezed beyond +/-1/16 in."}]'::jsonb),
    ('373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid, '[{"description":"Lippage <=1/32 in + measured warpage for joints <1/4 in (<=1/16 in + warpage for joints >=1/4 in). Field flatness matches the substrate limit for the tile size. All checks while mortar is plastic.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-qc1a","name":"Field inside lippage and flatness","requirement":"Lippage <=1/32 in + measured warpage for joints <1/4 in (<=1/16 in + warpage for joints >=1/4 in). Field flatness matches the substrate limit for the tile size. All checks while mortar is plastic.","qualityChecks":"Dimensional / flatness measurement: 4 ft straightedge on both diagonals and along each wall; fingertip on every other shared edge in a 10-tile sample per 50 sq ft."},{"description":"Lift samples show average contact >=80% dry / >=95% wet, >=85% in any square foot, no void >2 sq in, corners supported; photo and location logged for each lift.","type":"none","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-qc1b","name":"Coverage sample meets ANSI limits","requirement":"Lift samples show average contact >=80% dry / >=95% wet, >=85% in any square foot, no void >2 sq in, corners supported; photo and location logged for each lift.","qualityChecks":"Sample / frequency check: lift 1 tile per 50 sq ft plus any suspect area; photograph backs; reset below-limit tiles before skin-over."},{"description":"Every lippage, joint, coverage, or EJ171 failure found in this inspection is corrected and re-verified before the mortar open window closes.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-qc1c","name":"Corrections done while plastic","requirement":"Every lippage, joint, coverage, or EJ171 failure found in this inspection is corrected and re-verified before the mortar open window closes.","qualityChecks":"Short functional check: maintain a punch-list; each item marked corrected with time stamp before open time expires."}]'::jsonb),
    ('373adcbf-0a8c-42e9-9bcb-a5c100000002'::uuid, '[{"description":"Logged elapsed hours since the last tile was set are >= the selected mortar data-sheet cure-before-grout hours at the recorded ambient temperature (commonly 24 h at ~70 F; longer when cold or over impermeable assemblies).","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-pg-cure","name":"Thinset cure window complete","requirement":"Logged elapsed hours since the last tile was set are >= the selected mortar data-sheet cure-before-grout hours at the recorded ambient temperature (commonly 24 h at ~70 F; longer when cold or over impermeable assemblies).","qualityChecks":"Hold / soak / flood / pressure test: record set-finish time, selected sheet hours, and room temperature; block access until elapsed hours meet the gate; spot tap-test for hollow tiles before opening joints."}]'::jsonb),
    ('2e6fb34e-4d8e-4e8d-b503-dd8a6589263f'::uuid, '[{"description":"Joints are clear of mortar to at least two-thirds of the tile thickness (or the grout sheet depth if stricter) along every joint that will be packed.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-g1a","name":"Joints clear to full depth","requirement":"Joints are clear of mortar to at least two-thirds of the tile thickness (or the grout sheet depth if stricter) along every joint that will be packed.","qualityChecks":"Sample / frequency check: probe depth with a spacer or knife every 5 ft of joint plus all perimeter runs; clean any shallow segment before mixing grout."},{"description":"Joints are free of dust and standing water; a white cloth wipe in the joint shows no transfer immediately before packing.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-g1b","name":"Joint surfaces dry and dust free","requirement":"Joints are free of dust and standing water; a white cloth wipe in the joint shows no transfer immediately before packing.","qualityChecks":"Visual inspection: vacuum 100% of joints; cloth wipe at 4 field locations plus each wet-area zone."}]'::jsonb),
    ('52a7055b-0031-4056-9d1c-ac137deb184a'::uuid, '[{"description":"Every cementitious joint is packed full depth with no continuous voids and no pinholes at the tile edge; sample joints show solid fill when probed.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-ag-pack","name":"Joints packed full depth","requirement":"Every cementitious joint is packed full depth with no continuous voids and no pinholes at the tile edge; sample joints show solid fill when probed.","qualityChecks":"Sample / frequency check: after packing, probe 1 joint per 10 sq ft with a margin trowel tip; repack any void before cleanup hardens."},{"description":"Bulk grout is struck off and the first sponge pass is completed inside the grout data-sheet cleanup window so only a light haze remains.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-g2b","name":"Bulk residue off the faces","requirement":"Bulk grout is struck off and the first sponge pass is completed inside the grout data-sheet cleanup window so only a light haze remains.","qualityChecks":"Visual inspection: time the cleanup window from first placement; reject any area where residue has stiffened on the face before the first sponge pass."},{"description":"Every marked EJ171 movement joint remains free of cement grout for the full planned width, ready for elastomeric sealant.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-ag-ej","name":"EJ171 joints kept free of grout","requirement":"Every marked EJ171 movement joint remains free of cement grout for the full planned width, ready for elastomeric sealant.","qualityChecks":"Visual inspection: inspect 100% of soft-joint lines before haze wash; remove any grout intrusion immediately."}]'::jsonb),
    ('6c1baa26-0fbc-405e-bcf2-e393d7224d7e'::uuid, '[{"description":"No cement film remains under raking light; a white cloth wipe on 3 zones per room shows no transfer; joint profile depth is consistent within +/-1/16 in across sampled joints.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-g3a","name":"Faces clean; joints uniform","requirement":"No cement film remains under raking light; a white cloth wipe on 3 zones per room shows no transfer; joint profile depth is consistent within +/-1/16 in across sampled joints.","qualityChecks":"Visual inspection: raking light across each wall-facing field; cloth wipe at entry, center, and far wall; joint depth check on 5 joints per room."}]'::jsonb),
    ('373adcbf-0a8c-42e9-9bcb-a5c100000003'::uuid, '[{"description":"Elapsed hours since final wash meet the selected grout cure-before-sealer window (commonly 48-72 h for cement grout). A 2-hour plastic-sheet test at 2 locations shows no condensation before sealing.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-cg1a","name":"Grout dry through joint depth","requirement":"Elapsed hours since final wash meet the selected grout cure-before-sealer window (commonly 48-72 h for cement grout). A 2-hour plastic-sheet test at 2 locations shows no condensation before sealing.","qualityChecks":"Hold / soak / flood / pressure test: log wash-finish time and selected sheet hours; run plastic-sheet test overnight or >=2 h at center and near an exterior wall; do not seal if moisture appears."}]'::jsonb),
    ('373adcbf-0a8c-42e9-9bcb-a5c100000004'::uuid, '[{"description":"Sealer is applied only if the grout sheet requires it, at the recorded coverage rate and coat count; after the recorded cure time, water drops bead on 5 sampled joints for >=2 minutes without darkening.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-sl1a","name":"Grout joints repel water","requirement":"Sealer is applied only if the grout sheet requires it, at the recorded coverage rate and coat count; after the recorded cure time, water drops bead on 5 sampled joints for >=2 minutes without darkening.","qualityChecks":"Short functional check: place 5 water drops on joints (entry, center, far wall, wet zone if any, random); reject and recoats if a joint darkens within 2 minutes."},{"description":"Tile faces show no dried sealer film; a white cloth wipe on 3 face zones shows no residue and the tile slip/finish character is unchanged.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-sl1b","name":"Tile faces free of sealer film","requirement":"Tile faces show no dried sealer film; a white cloth wipe on 3 face zones shows no residue and the tile slip/finish character is unchanged.","qualityChecks":"Visual inspection: raking light plus cloth wipe at entry, center, and far wall within the wipe window on the sealer sheet."}]'::jsonb),
    ('373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, '[{"description":"Finished lippage stays <=1/32 in plus measured warpage for joints <1/4 in across inspected zones; no edge catches a credit card under raking light beyond that limit.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-ff1a","name":"Field passes raking-light plane","requirement":"Finished lippage stays <=1/32 in plus measured warpage for joints <1/4 in across inspected zones; no edge catches a credit card under raking light beyond that limit.","qualityChecks":"Dimensional / flatness measurement: raking light along each wall; credit-card / feeler check on 10 shared edges per 50 sq ft."},{"description":"Joint width taper over any 10 ft run is <=1/8 in; show-wall cut edges have no glaze chip that catches a fingernail beyond the grout joint width.","type":"major-aesthetics","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-ff1b","name":"Joints and cuts within tolerance","requirement":"Joint width taper over any 10 ft run is <=1/8 in; show-wall cut edges have no glaze chip that catches a fingernail beyond the grout joint width.","qualityChecks":"Dimensional / flatness measurement: measure joint width at start, mid, and end of each first-seen wall; fingernail pass on every show cut."},{"description":"Every EJ171-designated joint is free of cement grout and filled with the specified elastomeric sealant after cure, continuous wall-to-wall or as marked.","type":"performance-durability","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-ff1c","name":"Movement joints open and sealed","requirement":"Every EJ171-designated joint is free of cement grout and filled with the specified elastomeric sealant after cure, continuous wall-to-wall or as marked.","qualityChecks":"Visual inspection: inspect 100% of soft joints; probe for grout bridges; confirm sealant presence and tooling."},{"description":"White cloth wipes at entry, center, and far wall show no cement or sealer transfer; no haze visible under raking light in those zones.","type":"none","keyInputs":[],"potentialEffects":"","photosOfEffects":false,"mustGetRight":true,"allowances":"","referenceSpecification":"","id":"out-ff1d","name":"Haze and sealer film cleared","requirement":"White cloth wipes at entry, center, and far wall show no cement or sealer transfer; no haze visible under raking light in those zones.","qualityChecks":"Visual inspection: cloth wipe three zones per room; raking-light scan of each zone before release."}]'::jsonb)
  ) AS v(step_id, outputs)
  LOOP
    UPDATE public.operation_steps os
    SET outputs = r.outputs, updated_at = now()
    FROM public.phase_operations po
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE os.id = r.step_id
      AND os.operation_id = po.id
      AND pp.project_id = v_project_id
    AND coalesce(pp.is_standard, false) IS NOT TRUE
    AND coalesce(pp.is_linked, false) IS NOT TRUE
    AND pp.source_phase_id IS NULL
    AND pp.source_project_id IS NULL;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Output update missed owned step %.', r.step_id;
    END IF;
    v_updated := v_updated + 1;
  END LOOP;

  IF v_updated <> 19 THEN
    RAISE EXCEPTION 'Expected 19 output updates, got %.', v_updated;
  END IF;

  SELECT string_agg(os.step_title || ':' || (o->>'id'), ' | ')
  INTO v_bad
  FROM public.operation_steps os
  JOIN public.phase_operations po ON po.id = os.operation_id
  JOIN public.project_phases pp ON pp.id = po.phase_id
  CROSS JOIN LATERAL jsonb_array_elements(os.outputs) o
  WHERE pp.project_id = v_project_id
    AND coalesce(pp.is_standard, false) IS NOT TRUE
    AND coalesce(pp.is_linked, false) IS NOT TRUE
    AND pp.source_phase_id IS NULL
    AND pp.source_project_id IS NULL
    AND os.step_type IN ('quality_control_scaled', 'quality_control_non_scaled')
    AND coalesce(o->>'qualityChecks', '') !~* '^(Visual inspection|Dimensional / flatness measurement|Sample / frequency check|Short functional check|Hold / soak / flood / pressure test)';

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'QC outputs missing catalog method prefix: %', v_bad;
  END IF;

  RAISE NOTICE 'Tile Flooring step 3 output limits applied to % steps.', v_updated;
END
$migration$;

-- ##########################################################################
-- FROM 20261207190001_tile-flooring_step9_requirements.sql
-- ##########################################################################

-- Step 9 requirements second pass: 1:1 with kept outputs; mirrored limits; orphan cleanup.

DO $migration$
DECLARE
  v_project_id uuid;
  v_count integer;
  r record;
BEGIN
  SELECT id INTO v_project_id
  FROM public.projects
  WHERE id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid OR public_key = 'tile-flooring'
  ORDER BY CASE WHEN id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid THEN 0 ELSE 1 END
  LIMIT 1;
  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Tile Flooring Installation root project not found.';
  END IF;

  -- Replace owned-step quality requirements so deterministic ids win over legacy
  -- (operation_step_id, output_id) uniqueness. Cascade clears old FM chains.
  DELETE FROM public.pfmea_requirements req
  WHERE req.project_id = v_project_id
    AND EXISTS (
      SELECT 1
      FROM public.operation_steps os
      JOIN public.phase_operations po ON po.id = os.operation_id
      JOIN public.project_phases pp ON pp.id = po.phase_id
      WHERE os.id = req.operation_step_id
        AND pp.project_id = v_project_id
    AND coalesce(pp.is_standard, false) IS NOT TRUE
    AND coalesce(pp.is_linked, false) IS NOT TRUE
    AND pp.source_phase_id IS NULL
    AND pp.source_project_id IS NULL
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RAISE NOTICE 'Cleared % owned-step PFMEA requirements before second-pass insert.', v_count;

  INSERT INTO public.pfmea_requirements (
    id, project_id, operation_step_id, output_id, requirement_text, display_order
  )
  SELECT
    v.id, v_project_id, v.operation_step_id, v.output_id, v.requirement_text, v.display_order
  FROM (VALUES
    ('7d17988f-e5d9-56db-aa85-fc2adb2efdd7'::uuid, '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, 'out-m1a', 'The full tile area is free of dust, oil, curing compound, loose paint, and adhesive residue; a wipe glove shows no transfer before mortar.', 1),
    ('5b65539b-19f0-5b3a-a8cc-9d3a5da348b3'::uuid, '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, 'out-ci-flat', 'With any tile edge >=15 in: variation <=1/8 in in 10 ft and <=1/16 in in 2 ft. With all edges <15 in: <=1/4 in in 10 ft and <=1/16 in in 1 ft. Record measured max gaps.', 2),
    ('06bf3d20-d8f7-5863-a631-ec5b11cecaa9'::uuid, '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, 'out-m1c', 'Substrate category (wood / concrete) and the moisture test result required by the membrane or mortar data sheet are written on the run record before underlayment starts.', 3),
    ('905e1344-109a-5ed5-a5de-61a242a52199'::uuid, '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, 'out-ci-moist', 'No soft, rotten, or bounce-failed panels remain; moisture is at or below the selected product-sheet limit for the underlayment path chosen.', 4),
    ('88548617-9919-5adb-aa31-9cfb9b5d57fe'::uuid, 'd6b793a9-f226-458b-ad2e-51e9ac73e875'::uuid, 'out-m2a', 'Mortar is mixed at the published water:powder ratio, slaked the published minutes, and remixed with no liquid added after slake; pot life clock starts at first mix.', 1),
    ('598c8b5f-c3c7-51b9-adcf-29f5974b1ae7'::uuid, 'd6b793a9-f226-458b-ad2e-51e9ac73e875'::uuid, 'out-m2b', 'Mortar is combed at the membrane-specified notch over no more area than can be embedded inside the published open time; ridges stand without skinning.', 2),
    ('9b7d9765-8a8b-5420-ab35-ec940e283b9f'::uuid, 'd6b793a9-f226-458b-ad2e-51e9ac73e875'::uuid, 'out-tm-cov', 'Before accepting the sheet, dry coverage under a test lift is >=80% with ridges collapsed into the fleece and no void larger than 2 sq in.', 3),
    ('085863f4-3999-5345-a498-676a203df503'::uuid, '1fa3c0bd-cf6f-4712-9bc8-121edebe676d'::uuid, 'out-mem-bond', 'Fleece contact is continuous across the field (>=80% transfer on lift checks); seam overlaps or bands meet the printed width; corners and penetrations match the printed detail with no voids under the sheet.', 1),
    ('06e493a1-3957-513f-aded-e95b38b6495d'::uuid, '90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid, 'out-b1a', 'Panels are dry-laid full sheets first; no perimeter or field strip is narrower than 2 in unless the panel print allows a smaller minimum; cuts fit without forcing.', 1),
    ('9cf81345-d388-516b-a2e7-6fe4ffda0f1b'::uuid, '90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid, 'out-b1b', 'Panel-to-panel and panel-to-wall gaps equal the selected print value (typically 1/8 in) within +/-1/32 in along every joint measured.', 2),
    ('a8e2c4bb-b2ba-53ec-a6b5-bc4b82c76ee8'::uuid, '90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid, 'out-b1-stag', 'Backer end joints are offset >=16 in from subfloor end joints (or one full joist bay) so fasteners do not stack on the same unsupported line.', 3),
    ('0f34c6ba-a37b-537e-ae11-467d57afa17b'::uuid, '5068e3a2-862e-4aff-a649-f1422bd55a04'::uuid, 'out-b2a', 'Fastener type, field spacing, and edge distance match the panel print; heads are flush and not broken through the face; missing fasteners = 0 in a sampled 4 sq ft patch.', 1),
    ('f4200eb7-8d22-5a85-a4dc-ecc08764ba1a'::uuid, '5068e3a2-862e-4aff-a649-f1422bd55a04'::uuid, 'out-b2b', 'Fastened backer meets the same flatness limit as the substrate for the tile size (1/8 in in 10 ft and 1/16 in in 2 ft when any tile edge >=15 in; otherwise 1/4 in in 10 ft and 1/16 in in 1 ft).', 2),
    ('a991962e-d481-5bb5-a545-049ffefbf707'::uuid, '5c1f80b0-1f80-4bd9-bcab-1c5d4d82f5b0'::uuid, 'out-tb-seal', 'Every panel joint carries alkali-resistant tape centered on the joint, fully embedded in polymer-modified mortar, continuous end-to-end with no skipped gaps.', 1),
    ('0d4c0185-33de-5c10-a376-b2b72905a5ae'::uuid, '5c1f80b0-1f80-4bd9-bcab-1c5d4d82f5b0'::uuid, 'out-b3b', 'Embedded seams are feathered flush; a 2 ft straightedge across the seam shows <=1/32 in shoulder relative to the panel face.', 2),
    ('0d49e5f8-89db-5ba3-a378-31a1ac678299'::uuid, '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid, 'out-i1a', 'Start line and cut sizes are chalked so first-seen walls get cuts >= half tile (or the stricter plan minimum); selected joint width and EJ171 soft-joint lines are marked on the substrate.', 1),
    ('24a66b40-6f19-59c1-a3ff-2f8140f2d920'::uuid, '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid, 'out-i1b', 'Primary and secondary reference lines are square within 1/8 in over 10 ft and parallel to the wall the room is read from within 1/8 in over 10 ft.', 2),
    ('a08ed1ee-896c-536f-a3f5-2ebf5265a0f0'::uuid, '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid, 'out-lay-cut', 'Every planned perimeter cut on a first-seen wall is >= half a tile in the short dimension, or meets the recorded layout minimum when that minimum is stricter.', 3),
    ('a7291691-d92a-547c-a5de-d9a34058f58c'::uuid, '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, 'out-i2a', 'Every cut piece dry-fits in its location at the planned joint width (+/-1/16 in) without springing the neighboring tiles.', 1),
    ('d5543006-20b7-5f0d-add7-a4452b2914b2'::uuid, '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, 'out-i2-chip', 'On show edges, glaze chips are smaller than the planned grout joint width and no chip catches a fingernail beyond that width; no through-crack in the piece.', 2),
    ('c1e051c1-b096-53fc-ae64-3be692576c15'::uuid, '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, 'out-i2-fit', 'Cut length and width are within 1/32 in of the layout mark for that piece.', 3),
    ('f0926cea-f43c-53c1-a2f8-7a7b22bcf237'::uuid, '4738a5a5-8caf-4185-afa6-b8e6711e005b'::uuid, 'out-i3a', 'Mortar is mixed at the data sheet ratio, slaked the published time, remixed, and used within pot life with no liquid added after slake.', 1),
    ('1cf6f7f5-a32a-5a68-abf0-f2a8f1e0435e'::uuid, '4738a5a5-8caf-4185-afa6-b8e6711e005b'::uuid, 'out-ts-cov', 'Average mortar contact >=80% on interior dry floors and >=95% in wet areas; >=85% within any single square foot; no void >2 sq in; corners and edges fully supported.', 2),
    ('7479cb64-19f0-5cd8-a83b-e9acbaed733f'::uuid, '4738a5a5-8caf-4185-afa6-b8e6711e005b'::uuid, 'out-ts-class', 'Mortar class matches the tile and substrate: LHT / ANSI A118.15 (or manufacturer equivalent) when any edge is >15 in; otherwise the class named for the tile on the bag.', 3),
    ('5641d268-e5ad-5fec-acca-fc308a09106f'::uuid, '876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid, 'out-i4a', 'Joint width equals the planned spacer size within +/-1/16 in, never below 1/16 in; for running bond with any side >15 in, offset is <=33% unless the tile manufacturer allows more.', 1),
    ('ba615ef8-955a-550d-a4f8-c4ccdee626db'::uuid, '876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid, 'out-pl-lip', 'Lippage <=1/32 in plus measured tile warpage for joints from 1/16 in up to <1/4 in; <=1/16 in plus warpage for joints >=1/4 in. Correct while mortar is plastic.', 2),
    ('391a1829-1d7b-591c-a765-0c07ce77d1c5'::uuid, '876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid, 'out-pl-ej', 'Every marked EJ171 perimeter and field movement joint is free of thinset for the full joint width and continues as a soft joint through the set field.', 3),
    ('174bc16f-5c37-5f3b-a22b-ffd941e65cb5'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000005'::uuid, 'out-cl1a', 'Every shared edge in the Professional field carries clips at the spacing printed on the clip pack for this tile size; missing clip count = 0 on inspected edges.', 1),
    ('c87927b9-998d-5f5a-a732-eaa443b8a66d'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000005'::uuid, 'out-cl1b', 'After tension, lippage between clipped neighbors is <=1/32 in plus measured tile warpage for joints <1/4 in.', 2),
    ('25083716-6c0f-5efa-a868-939a10677c9b'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000005'::uuid, 'out-cl1c', 'After tension, joint width equals the planned spacer size within +/-1/16 in along clipped edges.', 3),
    ('819d0cdf-8472-5e6a-a2a4-44a6fcc5ff82'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid, 'out-qc1a', 'Lippage <=1/32 in + measured warpage for joints <1/4 in (<=1/16 in + warpage for joints >=1/4 in). Field flatness matches the substrate limit for the tile size. All checks while mortar is plastic.', 1),
    ('b73be05c-dea3-5eab-a48b-b0f4ec43cffc'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid, 'out-qc1b', 'Lift samples show average contact >=80% dry / >=95% wet, >=85% in any square foot, no void >2 sq in, corners supported; photo and location logged for each lift.', 2),
    ('aefb2a42-78e9-5003-a0a3-4f859c217950'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid, 'out-qc1c', 'Every lippage, joint, coverage, or EJ171 failure found in this inspection is corrected and re-verified before the mortar open window closes.', 3),
    ('14143d53-800a-544e-a1c0-464b10af6cdf'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000002'::uuid, 'out-pg-cure', 'Logged elapsed hours since the last tile was set are >= the selected mortar data-sheet cure-before-grout hours at the recorded ambient temperature (commonly 24 h at ~70 F; longer when cold or over impermeable assemblies).', 1),
    ('92c09edc-557f-5f08-a5f2-9ebde7ed3cc0'::uuid, '2e6fb34e-4d8e-4e8d-b503-dd8a6589263f'::uuid, 'out-g1a', 'Joints are clear of mortar to at least two-thirds of the tile thickness (or the grout sheet depth if stricter) along every joint that will be packed.', 1),
    ('38e8a9b7-f230-5eee-a0c0-842bcecbc910'::uuid, '2e6fb34e-4d8e-4e8d-b503-dd8a6589263f'::uuid, 'out-g1b', 'Joints are free of dust and standing water; a white cloth wipe in the joint shows no transfer immediately before packing.', 2),
    ('3148eb02-cf69-510c-aedd-d2e6239aeb10'::uuid, '52a7055b-0031-4056-9d1c-ac137deb184a'::uuid, 'out-ag-pack', 'Every cementitious joint is packed full depth with no continuous voids and no pinholes at the tile edge; sample joints show solid fill when probed.', 1),
    ('d37bc2c5-af6f-55d6-a0a0-564d5e58e568'::uuid, '52a7055b-0031-4056-9d1c-ac137deb184a'::uuid, 'out-g2b', 'Bulk grout is struck off and the first sponge pass is completed inside the grout data-sheet cleanup window so only a light haze remains.', 2),
    ('68edbb3e-0a77-5452-a5d8-361e12523ba2'::uuid, '52a7055b-0031-4056-9d1c-ac137deb184a'::uuid, 'out-ag-ej', 'Every marked EJ171 movement joint remains free of cement grout for the full planned width, ready for elastomeric sealant.', 3),
    ('3c2760c4-4257-5554-a9cb-7f125ebd2bed'::uuid, '6c1baa26-0fbc-405e-bcf2-e393d7224d7e'::uuid, 'out-g3a', 'No cement film remains under raking light; a white cloth wipe on 3 zones per room shows no transfer; joint profile depth is consistent within +/-1/16 in across sampled joints.', 1),
    ('e004e9bd-ec74-5f2b-ae87-b18ee8c57043'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000003'::uuid, 'out-cg1a', 'Elapsed hours since final wash meet the selected grout cure-before-sealer window (commonly 48-72 h for cement grout). A 2-hour plastic-sheet test at 2 locations shows no condensation before sealing.', 1),
    ('f8f86951-0f9b-523b-ae25-0e422d9ef2fb'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000004'::uuid, 'out-sl1a', 'Sealer is applied only if the grout sheet requires it, at the recorded coverage rate and coat count; after the recorded cure time, water drops bead on 5 sampled joints for >=2 minutes without darkening.', 1),
    ('8b7d9708-7599-5c58-af26-387fe3ccce49'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000004'::uuid, 'out-sl1b', 'Tile faces show no dried sealer film; a white cloth wipe on 3 face zones shows no residue and the tile slip/finish character is unchanged.', 2),
    ('fc8bfbf2-a24b-5f0f-a5ac-5f2aac6552be'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, 'out-ff1a', 'Finished lippage stays <=1/32 in plus measured warpage for joints <1/4 in across inspected zones; no edge catches a credit card under raking light beyond that limit.', 1),
    ('224037f6-da33-55f1-a334-e2fc4e8b9156'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, 'out-ff1b', 'Joint width taper over any 10 ft run is <=1/8 in; show-wall cut edges have no glaze chip that catches a fingernail beyond the grout joint width.', 2),
    ('3286b43b-4b5a-566e-ac3b-b8915dd280ef'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, 'out-ff1c', 'Every EJ171-designated joint is free of cement grout and filled with the specified elastomeric sealant after cure, continuous wall-to-wall or as marked.', 3),
    ('1154043c-f8fb-5d9f-aad9-43fd62884af6'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, 'out-ff1d', 'White cloth wipes at entry, center, and far wall show no cement or sealer transfer; no haze visible under raking light in those zones.', 4)
  ) AS v(id, operation_step_id, output_id, requirement_text, display_order);

  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 47 THEN
    RAISE EXCEPTION 'Expected % PFMEA requirements inserted, got %.', 47, v_count;
  END IF;

  RAISE NOTICE 'Tile Flooring step 9 requirements inserted (% kept outputs). Dropped output ids purged: %.', 47, 'out-m1b,out-ct1a,out-m3a,out-m3b,out-fb-plane,out-b3a,out-i2b,out-i3b,out-i4b,out-g2a';
END
$migration$;

-- ##########################################################################
-- FROM 20261207190002_tile-flooring_step9_failure_modes.sql
-- ##########################################################################

-- Step 9 failure-mode chain second pass for Tile Flooring kept outputs.

DO $migration$
DECLARE
  v_project_id uuid;
  v_count integer;
  r record;
BEGIN
  SELECT id INTO v_project_id
  FROM public.projects
  WHERE id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid OR public_key = 'tile-flooring'
  ORDER BY CASE WHEN id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid THEN 0 ELSE 1 END
  LIMIT 1;
  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Tile Flooring Installation root project not found.';
  END IF;

  FOR r IN SELECT * FROM (VALUES
    ('09f0e824-0fdc-55c6-a6cd-96cd985f6883'::uuid, '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, '7d17988f-e5d9-56db-aa85-fc2adb2efdd7'::uuid, 'Not achieved: The full tile area is free of dust, oil, curing compound, loose paint, and adhesive residue; a wipe glove shows no transfer before mortar.', 8),
    ('aee4fbaf-9cfa-50ea-af50-30dfc32f2570'::uuid, '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, '5b65539b-19f0-5b3a-a8cc-9d3a5da348b3'::uuid, 'Not achieved: With any tile edge >=15 in: variation <=1/8 in in 10 ft and <=1/16 in in 2 ft. With all edges <15 in: <=1/4 in in 10 ft and <=1/16 in in 1 ft. Record measured max gaps.', 9),
    ('fe5174a9-b7e4-5474-aa02-5914a1c90454'::uuid, '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, '06bf3d20-d8f7-5863-a631-ec5b11cecaa9'::uuid, 'Not achieved: Substrate category (wood / concrete) and the moisture test result required by the membrane or mortar data sheet are written on the run record before underlayment starts.', 6),
    ('c23529ef-0645-5574-a468-5ca589aeae70'::uuid, '17c7f59c-5920-4dfd-89ee-4394d87bb6d0'::uuid, '905e1344-109a-5ed5-a5de-61a242a52199'::uuid, 'Not achieved: No soft, rotten, or bounce-failed panels remain; moisture is at or below the selected product-sheet limit for the underlayment path chosen.', 8),
    ('ce2462c4-3700-5165-a055-bdc2925ef4fc'::uuid, 'd6b793a9-f226-458b-ad2e-51e9ac73e875'::uuid, '88548617-9919-5adb-aa31-9cfb9b5d57fe'::uuid, 'Not achieved: Mortar is mixed at the published water:powder ratio, slaked the published minutes, and remixed with no liquid added after slake; pot life clock starts at first mix.', 8),
    ('be59494b-049b-5a5a-a57c-068589a199f6'::uuid, 'd6b793a9-f226-458b-ad2e-51e9ac73e875'::uuid, '598c8b5f-c3c7-51b9-adcf-29f5974b1ae7'::uuid, 'Not achieved: Mortar is combed at the membrane-specified notch over no more area than can be embedded inside the published open time; ridges stand without skinning.', 8),
    ('71e4e141-601b-5eca-a770-c5c8c329a5eb'::uuid, 'd6b793a9-f226-458b-ad2e-51e9ac73e875'::uuid, '9b7d9765-8a8b-5420-ab35-ec940e283b9f'::uuid, 'Not achieved: Before accepting the sheet, dry coverage under a test lift is >=80% with ridges collapsed into the fleece and no void larger than 2 sq in.', 8),
    ('7681a1f3-239b-5de6-ac1f-3399e4ae9ea8'::uuid, '1fa3c0bd-cf6f-4712-9bc8-121edebe676d'::uuid, '085863f4-3999-5345-a498-676a203df503'::uuid, 'Not achieved: Fleece contact is continuous across the field (>=80% transfer on lift checks); seam overlaps or bands meet the printed width; corners and penetrations match the printed detail with no voids under the sheet.', 9),
    ('a153ae2f-7717-5481-a944-66d68ab74d61'::uuid, '90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid, '06e493a1-3957-513f-aded-e95b38b6495d'::uuid, 'Not achieved: Panels are dry-laid full sheets first; no perimeter or field strip is narrower than 2 in unless the panel print allows a smaller minimum; cuts fit without forcing.', 6),
    ('b530a9f1-90ab-576f-a617-979bcb8fdd93'::uuid, '90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid, '9cf81345-d388-516b-a2e7-6fe4ffda0f1b'::uuid, 'Not achieved: Panel-to-panel and panel-to-wall gaps equal the selected print value (typically 1/8 in) within +/-1/32 in along every joint measured.', 8),
    ('cedf6f48-2c4a-566e-a276-b70a5e4f8c4f'::uuid, '90428c0f-db43-4efe-9906-3e1469f9b7ba'::uuid, 'a8e2c4bb-b2ba-53ec-a6b5-bc4b82c76ee8'::uuid, 'Not achieved: Backer end joints are offset >=16 in from subfloor end joints (or one full joist bay) so fasteners do not stack on the same unsupported line.', 8),
    ('be55bd7c-4cfc-5c5c-a48e-1ee9fc71303c'::uuid, '5068e3a2-862e-4aff-a649-f1422bd55a04'::uuid, '0f34c6ba-a37b-537e-ae11-467d57afa17b'::uuid, 'Not achieved: Fastener type, field spacing, and edge distance match the panel print; heads are flush and not broken through the face; missing fasteners = 0 in a sampled 4 sq ft patch.', 8),
    ('aaf287f0-b6a3-515e-ade3-261ed196499f'::uuid, '5068e3a2-862e-4aff-a649-f1422bd55a04'::uuid, 'f4200eb7-8d22-5a85-a4dc-ecc08764ba1a'::uuid, 'Not achieved: Fastened backer meets the same flatness limit as the substrate for the tile size (1/8 in in 10 ft and 1/16 in in 2 ft when any tile edge >=15 in; otherwise 1/4 in in 10 ft and 1/16 in in 1 ft).', 8),
    ('bd35db49-b8f7-5a7d-af60-aca555107308'::uuid, '5c1f80b0-1f80-4bd9-bcab-1c5d4d82f5b0'::uuid, 'a991962e-d481-5bb5-a545-049ffefbf707'::uuid, 'Not achieved: Every panel joint carries alkali-resistant tape centered on the joint, fully embedded in polymer-modified mortar, continuous end-to-end with no skipped gaps.', 8),
    ('de474e52-940f-53d1-ae28-2bead9c92228'::uuid, '5c1f80b0-1f80-4bd9-bcab-1c5d4d82f5b0'::uuid, '0d4c0185-33de-5c10-a376-b2b72905a5ae'::uuid, 'Not achieved: Embedded seams are feathered flush; a 2 ft straightedge across the seam shows <=1/32 in shoulder relative to the panel face.', 8),
    ('38c80d8a-0dc0-5e0a-a0a2-d682a158c0dd'::uuid, '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid, '0d49e5f8-89db-5ba3-a378-31a1ac678299'::uuid, 'Not achieved: Start line and cut sizes are chalked so first-seen walls get cuts >= half tile (or the stricter plan minimum); selected joint width and EJ171 soft-joint lines are marked on the substrate.', 6),
    ('5f2b2591-2ba7-52c1-a23b-3dd12c479a08'::uuid, '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid, '24a66b40-6f19-59c1-a3ff-2f8140f2d920'::uuid, 'Not achieved: Primary and secondary reference lines are square within 1/8 in over 10 ft and parallel to the wall the room is read from within 1/8 in over 10 ft.', 7),
    ('ddcbf59f-5142-55b0-a5e2-ba9e33fe5d6b'::uuid, '3e6029b2-5bcc-4e4a-80dc-ba8d4cb7d620'::uuid, 'a08ed1ee-896c-536f-a3f5-2ebf5265a0f0'::uuid, 'Not achieved: Every planned perimeter cut on a first-seen wall is >= half a tile in the short dimension, or meets the recorded layout minimum when that minimum is stricter.', 7),
    ('3968515c-eea3-5e8b-a627-0752e611fb23'::uuid, '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, 'a7291691-d92a-547c-a5de-d9a34058f58c'::uuid, 'Not achieved: Every cut piece dry-fits in its location at the planned joint width (+/-1/16 in) without springing the neighboring tiles.', 6),
    ('cac7faaa-8164-5d6f-a97e-c1713a23e6f8'::uuid, '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, 'd5543006-20b7-5f0d-add7-a4452b2914b2'::uuid, 'Not achieved: On show edges, glaze chips are smaller than the planned grout joint width and no chip catches a fingernail beyond that width; no through-crack in the piece.', 7),
    ('4aaf3348-595c-5ab9-acb8-7216b270cd72'::uuid, '1adef138-8919-4d07-aeaa-ea957ce3504f'::uuid, 'c1e051c1-b096-53fc-ae64-3be692576c15'::uuid, 'Not achieved: Cut length and width are within 1/32 in of the layout mark for that piece.', 7),
    ('2a9b9df1-e852-5200-a0e2-cb4dd4c4e03b'::uuid, '4738a5a5-8caf-4185-afa6-b8e6711e005b'::uuid, 'f0926cea-f43c-53c1-a2f8-7a7b22bcf237'::uuid, 'Not achieved: Mortar is mixed at the data sheet ratio, slaked the published time, remixed, and used within pot life with no liquid added after slake.', 8),
    ('3d47e548-f403-5e3b-aec6-0cbd97dce478'::uuid, '4738a5a5-8caf-4185-afa6-b8e6711e005b'::uuid, '1cf6f7f5-a32a-5a68-abf0-f2a8f1e0435e'::uuid, 'Not achieved: Average mortar contact >=80% on interior dry floors and >=95% in wet areas; >=85% within any single square foot; no void >2 sq in; corners and edges fully supported.', 9),
    ('7e94d666-c27d-571b-afb5-7b3a5a17cebe'::uuid, '4738a5a5-8caf-4185-afa6-b8e6711e005b'::uuid, '7479cb64-19f0-5cd8-a83b-e9acbaed733f'::uuid, 'Not achieved: Mortar class matches the tile and substrate: LHT / ANSI A118.15 (or manufacturer equivalent) when any edge is >15 in; otherwise the class named for the tile on the bag.', 8),
    ('e39c6c5f-0d69-5ca9-aa15-7e82dce4d02c'::uuid, '876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid, '5641d268-e5ad-5fec-acca-fc308a09106f'::uuid, 'Not achieved: Joint width equals the planned spacer size within +/-1/16 in, never below 1/16 in; for running bond with any side >15 in, offset is <=33% unless the tile manufacturer allows more.', 7),
    ('c278ca04-bd67-52f6-a7e4-b13b59d629a6'::uuid, '876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid, 'ba615ef8-955a-550d-a4f8-c4ccdee626db'::uuid, 'Not achieved: Lippage <=1/32 in plus measured tile warpage for joints from 1/16 in up to <1/4 in; <=1/16 in plus warpage for joints >=1/4 in. Correct while mortar is plastic.', 9),
    ('0f63d079-e374-5498-a265-4f16d82be560'::uuid, '876a00bb-c501-473d-8d47-e88c57fe3b71'::uuid, '391a1829-1d7b-591c-a765-0c07ce77d1c5'::uuid, 'Not achieved: Every marked EJ171 perimeter and field movement joint is free of thinset for the full joint width and continues as a soft joint through the set field.', 8),
    ('ea8563ae-4a70-5563-aff2-d36209f5b8d9'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000005'::uuid, '174bc16f-5c37-5f3b-a22b-ffd941e65cb5'::uuid, 'Not achieved: Every shared edge in the Professional field carries clips at the spacing printed on the clip pack for this tile size; missing clip count = 0 on inspected edges.', 8),
    ('8b215dc5-005a-55a1-abd7-a6ba9d2ea9bc'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000005'::uuid, 'c87927b9-998d-5f5a-a732-eaa443b8a66d'::uuid, 'Not achieved: After tension, lippage between clipped neighbors is <=1/32 in plus measured tile warpage for joints <1/4 in.', 7),
    ('675b2792-a633-5c41-a64e-9740d543f4fe'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000005'::uuid, '25083716-6c0f-5efa-a868-939a10677c9b'::uuid, 'Not achieved: After tension, joint width equals the planned spacer size within +/-1/16 in along clipped edges.', 7),
    ('e67f50c9-1775-5204-a4a0-0656636007ff'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid, '819d0cdf-8472-5e6a-a2a4-44a6fcc5ff82'::uuid, 'Not achieved: Lippage <=1/32 in + measured warpage for joints <1/4 in (<=1/16 in + warpage for joints >=1/4 in). Field flatness matches the substrate limit for the tile size. All checks while mortar is plastic.', 7),
    ('15f5a129-d619-56a9-a5da-b3a2de63ef2b'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid, 'b73be05c-dea3-5eab-a48b-b0f4ec43cffc'::uuid, 'Not achieved: Lift samples show average contact >=80% dry / >=95% wet, >=85% in any square foot, no void >2 sq in, corners supported; photo and location logged for each lift.', 6),
    ('86d3f080-7cd0-5ecc-a5cb-bb888a79c3e8'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000001'::uuid, 'aefb2a42-78e9-5003-a0a3-4f859c217950'::uuid, 'Not achieved: Every lippage, joint, coverage, or EJ171 failure found in this inspection is corrected and re-verified before the mortar open window closes.', 8),
    ('1532e470-55fd-55f0-abc7-d107f115455e'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000002'::uuid, '14143d53-800a-544e-a1c0-464b10af6cdf'::uuid, 'Not achieved: Logged elapsed hours since the last tile was set are >= the selected mortar data-sheet cure-before-grout hours at the recorded ambient temperature (commonly 24 h at ~70 F; longer when cold or over impermeable assemblies).', 9),
    ('89cd6216-58a4-5f9f-a99c-09a482c7518b'::uuid, '2e6fb34e-4d8e-4e8d-b503-dd8a6589263f'::uuid, '92c09edc-557f-5f08-a5f2-9ebde7ed3cc0'::uuid, 'Not achieved: Joints are clear of mortar to at least two-thirds of the tile thickness (or the grout sheet depth if stricter) along every joint that will be packed.', 8),
    ('20dc9298-e5c7-56c3-a0d8-bf5e5dea547f'::uuid, '2e6fb34e-4d8e-4e8d-b503-dd8a6589263f'::uuid, '38e8a9b7-f230-5eee-a0c0-842bcecbc910'::uuid, 'Not achieved: Joints are free of dust and standing water; a white cloth wipe in the joint shows no transfer immediately before packing.', 8),
    ('b2753e92-d153-50ac-a6e4-163c8edb2478'::uuid, '52a7055b-0031-4056-9d1c-ac137deb184a'::uuid, '3148eb02-cf69-510c-aedd-d2e6239aeb10'::uuid, 'Not achieved: Every cementitious joint is packed full depth with no continuous voids and no pinholes at the tile edge; sample joints show solid fill when probed.', 8),
    ('b35b714b-0c3f-527c-ae21-7d906edf114b'::uuid, '52a7055b-0031-4056-9d1c-ac137deb184a'::uuid, 'd37bc2c5-af6f-55d6-a0a0-564d5e58e568'::uuid, 'Not achieved: Bulk grout is struck off and the first sponge pass is completed inside the grout data-sheet cleanup window so only a light haze remains.', 7),
    ('1f55e67c-7abb-5cdd-aaf2-1b3c47e8711f'::uuid, '52a7055b-0031-4056-9d1c-ac137deb184a'::uuid, '68edbb3e-0a77-5452-a5d8-361e12523ba2'::uuid, 'Not achieved: Every marked EJ171 movement joint remains free of cement grout for the full planned width, ready for elastomeric sealant.', 8),
    ('1abc66af-04d2-5112-abdb-4bd559ade3af'::uuid, '6c1baa26-0fbc-405e-bcf2-e393d7224d7e'::uuid, '3c2760c4-4257-5554-a9cb-7f125ebd2bed'::uuid, 'Not achieved: No cement film remains under raking light; a white cloth wipe on 3 zones per room shows no transfer; joint profile depth is consistent within +/-1/16 in across sampled joints.', 7),
    ('a9b29a1a-6ab7-5df5-aef3-7516b484316f'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000003'::uuid, 'e004e9bd-ec74-5f2b-ae87-b18ee8c57043'::uuid, 'Not achieved: Elapsed hours since final wash meet the selected grout cure-before-sealer window (commonly 48-72 h for cement grout). A 2-hour plastic-sheet test at 2 locations shows no condensation before sealing.', 8),
    ('b5d33bac-38f0-5f70-a4ea-abdc31654db1'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000004'::uuid, 'f8f86951-0f9b-523b-ae25-0e422d9ef2fb'::uuid, 'Not achieved: Sealer is applied only if the grout sheet requires it, at the recorded coverage rate and coat count; after the recorded cure time, water drops bead on 5 sampled joints for >=2 minutes without darkening.', 8),
    ('6b3981a8-232b-583c-a922-cf4be4e59fc2'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000004'::uuid, '8b7d9708-7599-5c58-af26-387fe3ccce49'::uuid, 'Not achieved: Tile faces show no dried sealer film; a white cloth wipe on 3 face zones shows no residue and the tile slip/finish character is unchanged.', 7),
    ('b16b97ce-de98-5abb-aab4-b06bbd2bab0d'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, 'fc8bfbf2-a24b-5f0f-a5ac-5f2aac6552be'::uuid, 'Not achieved: Finished lippage stays <=1/32 in plus measured warpage for joints <1/4 in across inspected zones; no edge catches a credit card under raking light beyond that limit.', 7),
    ('9772d1df-657c-5461-afb8-74d0649b4da2'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, '224037f6-da33-55f1-a334-e2fc4e8b9156'::uuid, 'Not achieved: Joint width taper over any 10 ft run is <=1/8 in; show-wall cut edges have no glaze chip that catches a fingernail beyond the grout joint width.', 7),
    ('d66fb8c2-8967-54ce-a47f-6a732653f192'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, '3286b43b-4b5a-566e-ac3b-b8915dd280ef'::uuid, 'Not achieved: Every EJ171-designated joint is free of cement grout and filled with the specified elastomeric sealant after cure, continuous wall-to-wall or as marked.', 8),
    ('42ce1520-65ba-522d-a28c-c90b252870c2'::uuid, '373adcbf-0a8c-42e9-9bcb-a5c100000006'::uuid, '1154043c-f8fb-5d9f-aad9-43fd62884af6'::uuid, 'Not achieved: White cloth wipes at entry, center, and far wall show no cement or sealer transfer; no haze visible under raking light in those zones.', 6)
  ) AS v(id, operation_step_id, requirement_id, failure_mode, severity_score)
  LOOP
    INSERT INTO public.pfmea_failure_modes (
      id, project_id, operation_step_id, requirement_id, failure_mode, severity_score
    ) VALUES (
      r.id, v_project_id, r.operation_step_id, r.requirement_id, r.failure_mode, r.severity_score
    )
    ON CONFLICT (id) DO UPDATE SET
      project_id = EXCLUDED.project_id,
      operation_step_id = EXCLUDED.operation_step_id,
      requirement_id = EXCLUDED.requirement_id,
      failure_mode = EXCLUDED.failure_mode,
      severity_score = EXCLUDED.severity_score,
      updated_at = now();
  END LOOP;

  -- Remove legacy FMs for our requirements that are not the deterministic FM id.
  DELETE FROM public.pfmea_failure_modes fm
  WHERE fm.project_id = v_project_id
    AND fm.requirement_id IN ('7d17988f-e5d9-56db-aa85-fc2adb2efdd7'::uuid, '5b65539b-19f0-5b3a-a8cc-9d3a5da348b3'::uuid, '06bf3d20-d8f7-5863-a631-ec5b11cecaa9'::uuid, '905e1344-109a-5ed5-a5de-61a242a52199'::uuid, '88548617-9919-5adb-aa31-9cfb9b5d57fe'::uuid, '598c8b5f-c3c7-51b9-adcf-29f5974b1ae7'::uuid, '9b7d9765-8a8b-5420-ab35-ec940e283b9f'::uuid, '085863f4-3999-5345-a498-676a203df503'::uuid, '06e493a1-3957-513f-aded-e95b38b6495d'::uuid, '9cf81345-d388-516b-a2e7-6fe4ffda0f1b'::uuid, 'a8e2c4bb-b2ba-53ec-a6b5-bc4b82c76ee8'::uuid, '0f34c6ba-a37b-537e-ae11-467d57afa17b'::uuid, 'f4200eb7-8d22-5a85-a4dc-ecc08764ba1a'::uuid, 'a991962e-d481-5bb5-a545-049ffefbf707'::uuid, '0d4c0185-33de-5c10-a376-b2b72905a5ae'::uuid, '0d49e5f8-89db-5ba3-a378-31a1ac678299'::uuid, '24a66b40-6f19-59c1-a3ff-2f8140f2d920'::uuid, 'a08ed1ee-896c-536f-a3f5-2ebf5265a0f0'::uuid, 'a7291691-d92a-547c-a5de-d9a34058f58c'::uuid, 'd5543006-20b7-5f0d-add7-a4452b2914b2'::uuid, 'c1e051c1-b096-53fc-ae64-3be692576c15'::uuid, 'f0926cea-f43c-53c1-a2f8-7a7b22bcf237'::uuid, '1cf6f7f5-a32a-5a68-abf0-f2a8f1e0435e'::uuid, '7479cb64-19f0-5cd8-a83b-e9acbaed733f'::uuid, '5641d268-e5ad-5fec-acca-fc308a09106f'::uuid, 'ba615ef8-955a-550d-a4f8-c4ccdee626db'::uuid, '391a1829-1d7b-591c-a765-0c07ce77d1c5'::uuid, '174bc16f-5c37-5f3b-a22b-ffd941e65cb5'::uuid, 'c87927b9-998d-5f5a-a732-eaa443b8a66d'::uuid, '25083716-6c0f-5efa-a868-939a10677c9b'::uuid, '819d0cdf-8472-5e6a-a2a4-44a6fcc5ff82'::uuid, 'b73be05c-dea3-5eab-a48b-b0f4ec43cffc'::uuid, 'aefb2a42-78e9-5003-a0a3-4f859c217950'::uuid, '14143d53-800a-544e-a1c0-464b10af6cdf'::uuid, '92c09edc-557f-5f08-a5f2-9ebde7ed3cc0'::uuid, '38e8a9b7-f230-5eee-a0c0-842bcecbc910'::uuid, '3148eb02-cf69-510c-aedd-d2e6239aeb10'::uuid, 'd37bc2c5-af6f-55d6-a0a0-564d5e58e568'::uuid, '68edbb3e-0a77-5452-a5d8-361e12523ba2'::uuid, '3c2760c4-4257-5554-a9cb-7f125ebd2bed'::uuid, 'e004e9bd-ec74-5f2b-ae87-b18ee8c57043'::uuid, 'f8f86951-0f9b-523b-ae25-0e422d9ef2fb'::uuid, '8b7d9708-7599-5c58-af26-387fe3ccce49'::uuid, 'fc8bfbf2-a24b-5f0f-a5ac-5f2aac6552be'::uuid, '224037f6-da33-55f1-a334-e2fc4e8b9156'::uuid, '3286b43b-4b5a-566e-ac3b-b8915dd280ef'::uuid, '1154043c-f8fb-5d9f-aad9-43fd62884af6'::uuid)
    AND fm.id NOT IN ('09f0e824-0fdc-55c6-a6cd-96cd985f6883'::uuid, 'aee4fbaf-9cfa-50ea-af50-30dfc32f2570'::uuid, 'fe5174a9-b7e4-5474-aa02-5914a1c90454'::uuid, 'c23529ef-0645-5574-a468-5ca589aeae70'::uuid, 'ce2462c4-3700-5165-a055-bdc2925ef4fc'::uuid, 'be59494b-049b-5a5a-a57c-068589a199f6'::uuid, '71e4e141-601b-5eca-a770-c5c8c329a5eb'::uuid, '7681a1f3-239b-5de6-ac1f-3399e4ae9ea8'::uuid, 'a153ae2f-7717-5481-a944-66d68ab74d61'::uuid, 'b530a9f1-90ab-576f-a617-979bcb8fdd93'::uuid, 'cedf6f48-2c4a-566e-a276-b70a5e4f8c4f'::uuid, 'be55bd7c-4cfc-5c5c-a48e-1ee9fc71303c'::uuid, 'aaf287f0-b6a3-515e-ade3-261ed196499f'::uuid, 'bd35db49-b8f7-5a7d-af60-aca555107308'::uuid, 'de474e52-940f-53d1-ae28-2bead9c92228'::uuid, '38c80d8a-0dc0-5e0a-a0a2-d682a158c0dd'::uuid, '5f2b2591-2ba7-52c1-a23b-3dd12c479a08'::uuid, 'ddcbf59f-5142-55b0-a5e2-ba9e33fe5d6b'::uuid, '3968515c-eea3-5e8b-a627-0752e611fb23'::uuid, 'cac7faaa-8164-5d6f-a97e-c1713a23e6f8'::uuid, '4aaf3348-595c-5ab9-acb8-7216b270cd72'::uuid, '2a9b9df1-e852-5200-a0e2-cb4dd4c4e03b'::uuid, '3d47e548-f403-5e3b-aec6-0cbd97dce478'::uuid, '7e94d666-c27d-571b-afb5-7b3a5a17cebe'::uuid, 'e39c6c5f-0d69-5ca9-aa15-7e82dce4d02c'::uuid, 'c278ca04-bd67-52f6-a7e4-b13b59d629a6'::uuid, '0f63d079-e374-5498-a265-4f16d82be560'::uuid, 'ea8563ae-4a70-5563-aff2-d36209f5b8d9'::uuid, '8b215dc5-005a-55a1-abd7-a6ba9d2ea9bc'::uuid, '675b2792-a633-5c41-a64e-9740d543f4fe'::uuid, 'e67f50c9-1775-5204-a4a0-0656636007ff'::uuid, '15f5a129-d619-56a9-a5da-b3a2de63ef2b'::uuid, '86d3f080-7cd0-5ecc-a5cb-bb888a79c3e8'::uuid, '1532e470-55fd-55f0-abc7-d107f115455e'::uuid, '89cd6216-58a4-5f9f-a99c-09a482c7518b'::uuid, '20dc9298-e5c7-56c3-a0d8-bf5e5dea547f'::uuid, 'b2753e92-d153-50ac-a6e4-163c8edb2478'::uuid, 'b35b714b-0c3f-527c-ae21-7d906edf114b'::uuid, '1f55e67c-7abb-5cdd-aaf2-1b3c47e8711f'::uuid, '1abc66af-04d2-5112-abdb-4bd559ade3af'::uuid, 'a9b29a1a-6ab7-5df5-aef3-7516b484316f'::uuid, 'b5d33bac-38f0-5f70-a4ea-abdc31654db1'::uuid, '6b3981a8-232b-583c-a922-cf4be4e59fc2'::uuid, 'b16b97ce-de98-5abb-aab4-b06bbd2bab0d'::uuid, '9772d1df-657c-5461-afb8-74d0649b4da2'::uuid, 'd66fb8c2-8967-54ce-a47f-6a732653f192'::uuid, '42ce1520-65ba-522d-a28c-c90b252870c2'::uuid);

  FOR r IN SELECT * FROM (VALUES
    ('fb351a59-fac3-55a4-a923-e2f50b1c7a82'::uuid, '09f0e824-0fdc-55c6-a6cd-96cd985f6883'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('e95cd26f-11c4-53dc-a192-7f9824a7a783'::uuid, 'aee4fbaf-9cfa-50ea-af50-30dfc32f2570'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 9),
    ('7b5e51ea-fbbf-51aa-a867-67b269b5314b'::uuid, 'fe5174a9-b7e4-5474-aa02-5914a1c90454'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 6),
    ('8712d4fb-9eb9-5f01-acf0-55810b174f6e'::uuid, 'c23529ef-0645-5574-a468-5ca589aeae70'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('39c42410-327f-568e-a3b7-97e6f013a3a3'::uuid, 'ce2462c4-3700-5165-a055-bdc2925ef4fc'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('1346a19c-07f6-530b-a6bf-c078953171be'::uuid, 'be59494b-049b-5a5a-a57c-068589a199f6'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('185795db-26db-5f1d-ab72-9c32084267a7'::uuid, '71e4e141-601b-5eca-a770-c5c8c329a5eb'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('677cab80-2050-577f-a52f-1d50e3c970a2'::uuid, '7681a1f3-239b-5de6-ac1f-3399e4ae9ea8'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 9),
    ('038cc305-00cd-5a69-acf7-ba88f915ffc4'::uuid, 'a153ae2f-7717-5481-a944-66d68ab74d61'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 6),
    ('d1bcfe6f-2d23-5be2-a8db-7f0573907d06'::uuid, 'b530a9f1-90ab-576f-a617-979bcb8fdd93'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('1cd9b781-4dac-53b0-a4b8-4015713cbc74'::uuid, 'cedf6f48-2c4a-566e-a276-b70a5e4f8c4f'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('c24b6428-5780-5a57-abbd-f68ed33b26ee'::uuid, 'be55bd7c-4cfc-5c5c-a48e-1ee9fc71303c'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('c5ca42f5-9136-503a-ac20-f24e5133ec7b'::uuid, 'aaf287f0-b6a3-515e-ade3-261ed196499f'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('89fd4a6d-04fa-53a4-a35b-797a1d33d32c'::uuid, 'bd35db49-b8f7-5a7d-af60-aca555107308'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('569379ba-72b5-55ed-a376-d47c0a98de16'::uuid, 'de474e52-940f-53d1-ae28-2bead9c92228'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('0ed4c835-6cd1-5ce3-aafb-dade7d103978'::uuid, '38c80d8a-0dc0-5e0a-a0a2-d682a158c0dd'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 6),
    ('547481b8-f3dd-583c-a593-5e615cc332be'::uuid, '5f2b2591-2ba7-52c1-a23b-3dd12c479a08'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('a2da0cc3-2440-56b1-a0dc-d7ce4daa9703'::uuid, 'ddcbf59f-5142-55b0-a5e2-ba9e33fe5d6b'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('93b36372-40d2-58d7-ad0e-9604c476d532'::uuid, '3968515c-eea3-5e8b-a627-0752e611fb23'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 6),
    ('0f045cfe-beb8-5307-adb9-9dcbe124f0b8'::uuid, 'cac7faaa-8164-5d6f-a97e-c1713a23e6f8'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('ca812da7-c781-5396-aaf7-0a0570ddea5f'::uuid, '4aaf3348-595c-5ab9-acb8-7216b270cd72'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('7c516b4e-f69c-55ec-af88-3051f9d9acc1'::uuid, '2a9b9df1-e852-5200-a0e2-cb4dd4c4e03b'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('77cd501f-1fbf-5260-a358-04c96b98060a'::uuid, '3d47e548-f403-5e3b-aec6-0cbd97dce478'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 9),
    ('996853af-c25b-5a3b-aa2f-6961a4dfbe0b'::uuid, '7e94d666-c27d-571b-afb5-7b3a5a17cebe'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('8ca13ce3-d92b-5f5b-a344-e60e205812d2'::uuid, 'e39c6c5f-0d69-5ca9-aa15-7e82dce4d02c'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('4eaa8860-fab1-5228-a1d4-6401e52fe115'::uuid, 'c278ca04-bd67-52f6-a7e4-b13b59d629a6'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 9),
    ('ca35429e-51f0-5254-acd0-854836094114'::uuid, '0f63d079-e374-5498-a265-4f16d82be560'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('33cc2267-69bf-53aa-a124-b84b5f5c29ff'::uuid, 'ea8563ae-4a70-5563-aff2-d36209f5b8d9'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('e5379635-35a1-548d-ae19-d6809540761e'::uuid, '8b215dc5-005a-55a1-abd7-a6ba9d2ea9bc'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('826ece65-1e42-526a-a5db-07ceeb6f527c'::uuid, '675b2792-a633-5c41-a64e-9740d543f4fe'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('f0621e84-2c2c-5e4e-a989-45a21e7de1c5'::uuid, 'e67f50c9-1775-5204-a4a0-0656636007ff'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('3c2886ce-b5f4-5cef-afa9-bb1eaaf15a3f'::uuid, '15f5a129-d619-56a9-a5da-b3a2de63ef2b'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 6),
    ('f6d5f4bf-60d5-5e23-a434-df4cd6cb7167'::uuid, '86d3f080-7cd0-5ecc-a5cb-bb888a79c3e8'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('c4831fd2-0366-5349-a5b4-f03ff2ff054c'::uuid, '1532e470-55fd-55f0-abc7-d107f115455e'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 9),
    ('f3f295ee-5479-5349-a1ed-2df9072d14f6'::uuid, '89cd6216-58a4-5f9f-a99c-09a482c7518b'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('1604ec98-1384-5bd0-a96f-88030fc99117'::uuid, '20dc9298-e5c7-56c3-a0d8-bf5e5dea547f'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('8a61d35c-8d4b-5792-a224-54a96eacdf45'::uuid, 'b2753e92-d153-50ac-a6e4-163c8edb2478'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('45cd98bd-df4e-5fae-afa4-476bb5f6b57d'::uuid, 'b35b714b-0c3f-527c-ae21-7d906edf114b'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('cf77c57e-a8dc-5fa4-a5db-4a3dc68fe703'::uuid, '1f55e67c-7abb-5cdd-aaf2-1b3c47e8711f'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('f38d2baf-7d14-5c86-a2ff-32c1c203644b'::uuid, '1abc66af-04d2-5112-abdb-4bd559ade3af'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('a0834748-a10b-5e66-a7d8-15d27f991d2a'::uuid, 'a9b29a1a-6ab7-5df5-aef3-7516b484316f'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('48302ec5-cc1b-5a63-a26f-0932e02302b8'::uuid, 'b5d33bac-38f0-5f70-a4ea-abdc31654db1'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('b8221d9d-656e-5942-a1dc-e6a37bdca3ca'::uuid, '6b3981a8-232b-583c-a922-cf4be4e59fc2'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('1c43ed70-08b3-57ae-ad8f-034243d566f9'::uuid, 'b16b97ce-de98-5abb-aab4-b06bbd2bab0d'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('5014d7ba-c2bf-53c0-ad71-866b771793d4'::uuid, '9772d1df-657c-5461-afb8-74d0649b4da2'::uuid, 'Visible defect that forces remake, discount, or ongoing dissatisfaction with the finished floor.', 7),
    ('16a59bc5-2494-5b25-af3a-f23adea8b5aa'::uuid, 'd66fb8c2-8967-54ce-a47f-6a732653f192'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 8),
    ('128e0085-4bec-514d-a7b5-8a58047487ac'::uuid, '42ce1520-65ba-522d-a28c-c90b252870c2'::uuid, 'Premature tile or joint failure, hollow spots, or moisture path that requires tear-out to correct.', 6)
  ) AS v(id, failure_mode_id, effect_description, severity_score)
  LOOP
    INSERT INTO public.pfmea_potential_effects (id, failure_mode_id, effect_description, severity_score)
    VALUES (r.id, r.failure_mode_id, r.effect_description, r.severity_score)
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      effect_description = EXCLUDED.effect_description,
      severity_score = EXCLUDED.severity_score,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
    ('60f3a7fe-4394-5ff1-a4d3-093a34c20a41'::uuid, '09f0e824-0fdc-55c6-a6cd-96cd985f6883'::uuid, 'Process control missed the quantified gate for "Subfloor clean and bondable" during Clean and inspect subfloor.', 5, 'process_design'::text, 'output', 'out-m1a'),
    ('8a25cfc3-52b8-5b14-ae45-49cb5eb910bd'::uuid, 'aee4fbaf-9cfa-50ea-af50-30dfc32f2570'::uuid, 'Process control missed the quantified gate for "Substrate flatness within tile limit" during Clean and inspect subfloor.', 5, 'process_design'::text, 'output', 'out-ci-flat'),
    ('d4b70f82-624b-5dfa-af8f-71d9e533bf5e'::uuid, 'fe5174a9-b7e4-5474-aa02-5914a1c90454'::uuid, 'Process control missed the quantified gate for "Substrate type and moisture recorded" during Clean and inspect subfloor.', 5, 'process_design'::text, 'output', 'out-m1c'),
    ('d873eeee-8fa1-58ab-a3ee-4de45bf0f193'::uuid, 'c23529ef-0645-5574-a468-5ca589aeae70'::uuid, 'Process control missed the quantified gate for "Substrate sound and dry enough" during Clean and inspect subfloor.', 5, 'process_design'::text, 'output', 'out-ci-moist'),
    ('6fb7406d-21ed-5752-aff2-6cb03e9e02c3'::uuid, 'ce2462c4-3700-5165-a055-bdc2925ef4fc'::uuid, 'Process control missed the quantified gate for "Mortar mixed to data sheet ratio" during Spread mortar for membrane.', 3, 'process_design'::text, 'output', 'out-m2a'),
    ('0c3875c5-938b-5c66-a221-293239e3fb1b'::uuid, 'be59494b-049b-5a5a-a57c-068589a199f6'::uuid, 'Process control missed the quantified gate for "Combed mortar wet and ready" during Spread mortar for membrane.', 3, 'process_design'::text, 'output', 'out-m2b'),
    ('e3a4d6ab-9b89-5c58-acd7-c50e357172dc'::uuid, '71e4e141-601b-5eca-a770-c5c8c329a5eb'::uuid, 'Process control missed the quantified gate for "Membrane thinset coverage ready" during Spread mortar for membrane.', 5, 'process_design'::text, 'output', 'out-tm-cov'),
    ('058ceecd-45b9-5e24-ac6c-a0328e2049e9'::uuid, '7681a1f3-239b-5de6-ac1f-3399e4ae9ea8'::uuid, 'Process control missed the quantified gate for "Membrane bonded with sealed seams" during Embed membrane and detail seams.', 5, 'process_design'::text, 'output', 'out-mem-bond'),
    ('0c3ad324-7123-51ce-a469-96a1f1ae2c00'::uuid, 'a153ae2f-7717-5481-a944-66d68ab74d61'::uuid, 'Process control missed the quantified gate for "Panels cut and dry-laid to plan" during Cut and fit backer panels.', 3, 'process_design'::text, 'output', 'out-b1a'),
    ('af86912f-b4db-5b29-a608-ee9150ed2081'::uuid, 'b530a9f1-90ab-576f-a617-979bcb8fdd93'::uuid, 'Process control missed the quantified gate for "Edge and field gaps set" during Cut and fit backer panels.', 3, 'process_design'::text, 'output', 'out-b1b'),
    ('faf2c8a3-2404-5239-a51f-6b79a9cb4aa7'::uuid, 'cedf6f48-2c4a-566e-a276-b70a5e4f8c4f'::uuid, 'Process control missed the quantified gate for "Backer joints staggered off subfloor" during Cut and fit backer panels.', 3, 'process_design'::text, 'output', 'out-b1-stag'),
    ('bd4bb7d2-a6f5-56df-a175-8cd432a66f4e'::uuid, 'be55bd7c-4cfc-5c5c-a48e-1ee9fc71303c'::uuid, 'Process control missed the quantified gate for "Fastener grid complete" during Fasten backer to subfloor.', 3, 'process_design'::text, 'output', 'out-b2a'),
    ('1da5693f-e2de-5f1f-a2d9-77cc6a557ed8'::uuid, 'aaf287f0-b6a3-515e-ade3-261ed196499f'::uuid, 'Process control missed the quantified gate for "Panel plane ready for tile" during Fasten backer to subfloor.', 5, 'process_design'::text, 'output', 'out-b2b'),
    ('b45ce1b4-088b-5645-aca8-a8606adf9bd3'::uuid, 'bd35db49-b8f7-5a7d-af60-aca555107308'::uuid, 'Process control missed the quantified gate for "Backer seams taped continuous" during Tape or mesh seams and embed.', 3, 'process_design'::text, 'output', 'out-tb-seal'),
    ('cbbe6e75-27e9-5273-a3c7-c3afb3f18c33'::uuid, 'de474e52-940f-53d1-ae28-2bead9c92228'::uuid, 'Process control missed the quantified gate for "Seam plane flush with panel" during Tape or mesh seams and embed.', 3, 'process_design'::text, 'output', 'out-b3b'),
    ('937332bd-c4e5-593d-ae99-88ade6b8deaa'::uuid, '38c80d8a-0dc0-5e0a-a0a2-d682a158c0dd'::uuid, 'Process control missed the quantified gate for "Balanced cut plan on floor" during Layout and reference lines.', 5, 'process_design'::text, 'output', 'out-i1a'),
    ('c7603300-a22a-5876-afa9-a56665a1804c'::uuid, '5f2b2591-2ba7-52c1-a23b-3dd12c479a08'::uuid, 'Process control missed the quantified gate for "Square reference lines snapped" during Layout and reference lines.', 3, 'process_design'::text, 'output', 'out-i1b'),
    ('f825e81d-c12a-5b54-ada3-11aca1996aa2'::uuid, 'ddcbf59f-5142-55b0-a5e2-ba9e33fe5d6b'::uuid, 'Process control missed the quantified gate for "Perimeter cuts meet half-tile min" during Layout and reference lines.', 3, 'process_design'::text, 'output', 'out-lay-cut'),
    ('bb7169e9-c39a-5f6c-aa68-8d9d6eb670e8'::uuid, '3968515c-eea3-5e8b-a627-0752e611fb23'::uuid, 'Process control missed the quantified gate for "Cuts dry-fit at joint width" during Cut tiles to layout.', 3, 'process_design'::text, 'output', 'out-i2a'),
    ('355a2102-f75c-523b-a31a-91ecb4bb2cd2'::uuid, 'cac7faaa-8164-5d6f-a97e-c1713a23e6f8'::uuid, 'Process control missed the quantified gate for "Cut edges within joint hide" during Cut tiles to layout.', 3, 'process_design'::text, 'output', 'out-i2-chip'),
    ('2e705842-d5ee-5941-aedf-064447fae10e'::uuid, '4aaf3348-595c-5ab9-acb8-7216b270cd72'::uuid, 'Process control missed the quantified gate for "Cut matches layout mark" during Cut tiles to layout.', 3, 'process_design'::text, 'output', 'out-i2-fit'),
    ('0bd1fb29-0bc5-5542-a0ea-0b8fee391de7'::uuid, '2a9b9df1-e852-5200-a0e2-cb4dd4c4e03b'::uuid, 'Process control missed the quantified gate for "Mortar mixed and slaked to spec" during Spread mortar and verify coverage.', 3, 'process_design'::text, 'output', 'out-i3a'),
    ('24dbb699-f5ab-5dd4-ac95-d32b1bfd00ea'::uuid, '3d47e548-f403-5e3b-aec6-0cbd97dce478'::uuid, 'Process control missed the quantified gate for "Mortar contact area proven" during Spread mortar and verify coverage.', 5, 'process_design'::text, 'output', 'out-ts-cov'),
    ('76e6503a-1112-572b-a30f-7d311d032961'::uuid, '7e94d666-c27d-571b-afb5-7b3a5a17cebe'::uuid, 'Process control missed the quantified gate for "Mortar class matched to tile" during Spread mortar and verify coverage.', 3, 'process_design'::text, 'output', 'out-ts-class'),
    ('4ac9b7d6-dbec-51bf-a4c0-872d8e0d0db8'::uuid, 'e39c6c5f-0d69-5ca9-aa15-7e82dce4d02c'::uuid, 'Process control missed the quantified gate for "Tile set to layout and joints" during Set tile, beat-in, and check plane.', 5, 'process_design'::text, 'output', 'out-i4a'),
    ('0fd360c1-f73b-5341-aaae-1b458817e9ba'::uuid, 'c278ca04-bd67-52f6-a7e4-b13b59d629a6'::uuid, 'Process control missed the quantified gate for "Lippage inside limit while plastic" during Set tile, beat-in, and check plane.', 5, 'process_design'::text, 'output', 'out-pl-lip'),
    ('e7d4454f-3e2a-5986-aa9c-b10f8f8b4027'::uuid, '0f63d079-e374-5498-a265-4f16d82be560'::uuid, 'Process control missed the quantified gate for "EJ171 joints left open in bed" during Set tile, beat-in, and check plane.', 5, 'process_design'::text, 'output', 'out-pl-ej'),
    ('2cc82288-dce0-58ba-acba-b8e27a32fc4f'::uuid, 'ea8563ae-4a70-5563-aff2-d36209f5b8d9'::uuid, 'Process control missed the quantified gate for "Clips seated on shared edges" during Install leveling clips and verify plane.', 3, 'process_design'::text, 'output', 'out-cl1a'),
    ('a5de86dc-9235-5aab-a756-219e1d519217'::uuid, '8b215dc5-005a-55a1-abd7-a6ba9d2ea9bc'::uuid, 'Process control missed the quantified gate for "Adjacent faces flush under tension" during Install leveling clips and verify plane.', 5, 'process_design'::text, 'output', 'out-cl1b'),
    ('5035aab9-19fc-530b-ac1d-111aa1838efb'::uuid, '675b2792-a633-5c41-a64e-9740d543f4fe'::uuid, 'Process control missed the quantified gate for "Joint width held after tension" during Install leveling clips and verify plane.', 3, 'process_design'::text, 'output', 'out-cl1c'),
    ('5729de8b-e72f-5f0c-a847-afb7b0461335'::uuid, 'e67f50c9-1775-5204-a4a0-0656636007ff'::uuid, 'Process control missed the quantified gate for "Field inside lippage and flatness" during Inspect set tile before cure.', 5, 'process_design'::text, 'output', 'out-qc1a'),
    ('f7a50ed2-907b-5a6f-a751-72381293aab9'::uuid, '15f5a129-d619-56a9-a5da-b3a2de63ef2b'::uuid, 'Process control missed the quantified gate for "Coverage sample meets ANSI limits" during Inspect set tile before cure.', 5, 'process_design'::text, 'output', 'out-qc1b'),
    ('34c02119-faee-51b6-a10b-7e1884b4f72c'::uuid, '86d3f080-7cd0-5ecc-a5cb-bb888a79c3e8'::uuid, 'Process control missed the quantified gate for "Corrections done while plastic" during Inspect set tile before cure.', 5, 'process_design'::text, 'output', 'out-qc1c'),
    ('498391ac-9e01-5a1f-a867-019f327128fa'::uuid, '1532e470-55fd-55f0-abc7-d107f115455e'::uuid, 'Process control missed the quantified gate for "Thinset cure window complete" during Cure thinset before grouting.', 5, 'process_design'::text, 'output', 'out-pg-cure'),
    ('98507a58-e215-54ca-a49d-7b6d528bf9e0'::uuid, '89cd6216-58a4-5f9f-a99c-09a482c7518b'::uuid, 'Process control missed the quantified gate for "Joints clear to full depth" during Prepare joints for grout.', 3, 'process_design'::text, 'output', 'out-g1a'),
    ('b7ee13ed-5559-5481-a2be-faeb4cf22d6d'::uuid, '20dc9298-e5c7-56c3-a0d8-bf5e5dea547f'::uuid, 'Process control missed the quantified gate for "Joint surfaces dry and dust free" during Prepare joints for grout.', 3, 'process_design'::text, 'output', 'out-g1b'),
    ('7474c824-fe43-539b-ad6a-828b18717789'::uuid, 'b2753e92-d153-50ac-a6e4-163c8edb2478'::uuid, 'Process control missed the quantified gate for "Joints packed full depth" during Pack grout and initial clean.', 3, 'process_design'::text, 'output', 'out-ag-pack'),
    ('486a2602-8bb0-58d9-a49b-3d594581e2e5'::uuid, 'b35b714b-0c3f-527c-ae21-7d906edf114b'::uuid, 'Process control missed the quantified gate for "Bulk residue off the faces" during Pack grout and initial clean.', 3, 'process_design'::text, 'output', 'out-g2b'),
    ('c7eb8710-ffcc-5f8c-a16c-c806a95be10b'::uuid, '1f55e67c-7abb-5cdd-aaf2-1b3c47e8711f'::uuid, 'Process control missed the quantified gate for "EJ171 joints kept free of grout" during Pack grout and initial clean.', 5, 'process_design'::text, 'output', 'out-ag-ej'),
    ('f0b55b1c-d7a7-57b7-a3cd-6be49003834e'::uuid, '1abc66af-04d2-5112-abdb-4bd559ade3af'::uuid, 'Process control missed the quantified gate for "Faces clean; joints uniform" during Wash haze and tool joints.', 3, 'process_design'::text, 'output', 'out-g3a'),
    ('d5c02fb4-f923-5f91-a942-aeee34edcec9'::uuid, 'a9b29a1a-6ab7-5df5-aef3-7516b484316f'::uuid, 'Process control missed the quantified gate for "Grout dry through joint depth" during Cure grout before sealing.', 5, 'process_design'::text, 'output', 'out-cg1a'),
    ('c5a7e239-822c-5be9-ab23-986c9f182116'::uuid, 'b5d33bac-38f0-5f70-a4ea-abdc31654db1'::uuid, 'Process control missed the quantified gate for "Grout joints repel water" during Apply grout sealer.', 5, 'process_design'::text, 'output', 'out-sl1a'),
    ('86697bad-84d7-5a73-a486-a4e46492e42b'::uuid, '6b3981a8-232b-583c-a922-cf4be4e59fc2'::uuid, 'Process control missed the quantified gate for "Tile faces free of sealer film" during Apply grout sealer.', 3, 'process_design'::text, 'output', 'out-sl1b'),
    ('a4d28a12-ccde-52f4-a5c5-576a61bf583e'::uuid, 'b16b97ce-de98-5abb-aab4-b06bbd2bab0d'::uuid, 'Process control missed the quantified gate for "Field passes raking-light plane" during Final finish inspection.', 5, 'process_design'::text, 'output', 'out-ff1a'),
    ('1df49fce-1343-578c-aae5-8654022697cb'::uuid, '9772d1df-657c-5461-afb8-74d0649b4da2'::uuid, 'Process control missed the quantified gate for "Joints and cuts within tolerance" during Final finish inspection.', 3, 'process_design'::text, 'output', 'out-ff1b'),
    ('a1a10dfe-4e67-5c65-a2f4-61051efb3107'::uuid, 'd66fb8c2-8967-54ce-a47f-6a732653f192'::uuid, 'Process control missed the quantified gate for "Movement joints open and sealed" during Final finish inspection.', 5, 'process_design'::text, 'output', 'out-ff1c'),
    ('bd38d643-97fd-59b0-a2fe-7c21793c767e'::uuid, '42ce1520-65ba-522d-a28c-c90b252870c2'::uuid, 'Process control missed the quantified gate for "Haze and sealer film cleared" during Final finish inspection.', 3, 'process_design'::text, 'output', 'out-ff1d')
  ) AS v(id, failure_mode_id, cause_description, occurrence_score, occurrence_driver, implicated_item_kind, implicated_item_id)
  LOOP
    INSERT INTO public.pfmea_potential_causes (
      id, failure_mode_id, cause_description, occurrence_score, occurrence_driver, implicated_item_kind, implicated_item_id
    ) VALUES (
      r.id, r.failure_mode_id, r.cause_description, r.occurrence_score, r.occurrence_driver,
      r.implicated_item_kind::public.risk_item_kind, r.implicated_item_id
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      cause_description = EXCLUDED.cause_description,
      occurrence_score = EXCLUDED.occurrence_score,
      occurrence_driver = EXCLUDED.occurrence_driver,
      implicated_item_kind = EXCLUDED.implicated_item_kind,
      implicated_item_id = EXCLUDED.implicated_item_id,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
    ('44ca2aa8-a4a7-5391-adea-547aadc9a25f'::uuid, '09f0e824-0fdc-55c6-a6cd-96cd985f6883'::uuid, '60f3a7fe-4394-5ff1-a4d3-093a34c20a41'::uuid, 'prevention', 'Stop at the written limit for Subfloor clean and bondable: Visual inspection: walk 100% of the field under bright light', NULL::integer, 'procedural'),
    ('939b7e0c-d7f1-56a2-aba2-003274fd4026'::uuid, 'aee4fbaf-9cfa-50ea-af50-30dfc32f2570'::uuid, '8a25cfc3-52b8-5b14-ae45-49cb5eb910bd'::uuid, 'prevention', 'Stop at the written limit for Substrate flatness within tile limit: Dimensional / flatness measurement: 8 ft or longer straightedge on a 10 ft grid plus doorways', NULL::integer, 'procedural'),
    ('de314d3e-d92d-5eb2-ae99-d4e5fc597b2a'::uuid, 'fe5174a9-b7e4-5474-aa02-5914a1c90454'::uuid, 'd4b70f82-624b-5dfa-af8f-71d9e533bf5e'::uuid, 'prevention', 'Stop at the written limit for Substrate type and moisture recorded: Sample / frequency check: one moisture reading per room (or per slab pour) when the product sheet requires RH/MVER', NULL::integer, 'procedural'),
    ('cafcc86c-f9f4-5288-a72e-c5130a568102'::uuid, 'c23529ef-0645-5574-a468-5ca589aeae70'::uuid, 'd873eeee-8fa1-58ab-a3ee-4de45bf0f193'::uuid, 'prevention', 'Stop at the written limit for Substrate sound and dry enough: Short functional check: heel-drop / bounce walk on 2 ft grid', NULL::integer, 'procedural'),
    ('8ece68a7-2504-59c4-ac64-32156f1c73e7'::uuid, 'ce2462c4-3700-5165-a055-bdc2925ef4fc'::uuid, '6fb7406d-21ed-5752-aff2-6cb03e9e02c3'::uuid, 'prevention', 'Stop at the written limit for Mortar mixed to data sheet ratio: Sample / frequency check: weigh or measure water for every bag', NULL::integer, 'procedural'),
    ('49b0c12d-ef2c-591d-a8e8-d16e4f448ac0'::uuid, 'be59494b-049b-5a5a-a57c-068589a199f6'::uuid, '0c3875c5-938b-5c66-a221-293239e3fb1b'::uuid, 'prevention', 'Stop at the written limit for Combed mortar wet and ready: Visual inspection: fingertip on ridge tops every 10 sq ft', NULL::integer, 'procedural'),
    ('851310ec-256e-509c-a31b-18dae7394ec3'::uuid, '71e4e141-601b-5eca-a770-c5c8c329a5eb'::uuid, 'e3a4d6ab-9b89-5c58-acd7-c50e357172dc'::uuid, 'prevention', 'Stop at the written limit for Membrane thinset coverage ready: Sample / frequency check: lift a 1 sq ft corner after embed on the first sheet and again every 50 sq ft', NULL::integer, 'procedural'),
    ('ddb3f4c0-07b1-5b55-a027-ccbe0ac908ee'::uuid, '7681a1f3-239b-5de6-ac1f-3399e4ae9ea8'::uuid, '058ceecd-45b9-5e24-ac6c-a0328e2049e9'::uuid, 'prevention', 'Stop at the written limit for Membrane bonded with sealed seams: Sample / frequency check: lift check first sheet + every 50 sq ft', NULL::integer, 'procedural'),
    ('17ad9f4d-0aae-5c1a-a8be-51f60c93c813'::uuid, 'a153ae2f-7717-5481-a944-66d68ab74d61'::uuid, '0c3ad324-7123-51ce-a469-96a1f1ae2c00'::uuid, 'prevention', 'Stop at the written limit for Panels cut and dry-laid to plan: Dimensional / flatness measurement: tape every cut strip at walls and openings', NULL::integer, 'procedural'),
    ('231b2af6-edd7-5276-a988-526796247fe2'::uuid, 'b530a9f1-90ab-576f-a617-979bcb8fdd93'::uuid, 'af86912f-b4db-5b29-a608-ee9150ed2081'::uuid, 'prevention', 'Stop at the written limit for Edge and field gaps set: Dimensional / flatness measurement: check gaps with a 1/8 in spacer or feeler at mid-span of each joint and at corners.', NULL::integer, 'procedural'),
    ('6abc00b8-a70b-5278-ab16-cd5006be4236'::uuid, 'cedf6f48-2c4a-566e-a276-b70a5e4f8c4f'::uuid, 'faf2c8a3-2404-5239-a51f-6b79a9cb4aa7'::uuid, 'prevention', 'Stop at the written limit for Backer joints staggered off subfloor: Visual inspection: mark subfloor joints before setting backer', NULL::integer, 'procedural'),
    ('114e58a7-8bd1-5e09-aaa1-ae41eb6c2e2b'::uuid, 'be55bd7c-4cfc-5c5c-a48e-1ee9fc71303c'::uuid, 'bd4bb7d2-a6f5-56df-a175-8cd432a66f4e'::uuid, 'prevention', 'Stop at the written limit for Fastener grid complete: Sample / frequency check: count fasteners in one 2 ft x 2 ft patch per panel against the printed schedule', NULL::integer, 'procedural'),
    ('6ef54e2b-000c-5365-a744-14e67c1d38ef'::uuid, 'aaf287f0-b6a3-515e-ade3-261ed196499f'::uuid, '1da5693f-e2de-5f1f-a2d9-77cc6a557ed8'::uuid, 'prevention', 'Stop at the written limit for Panel plane ready for tile: Dimensional / flatness measurement: straightedge across panel centers and seams after fastening', NULL::integer, 'procedural'),
    ('393433a0-f49b-5d10-a813-056d8bdbdfb7'::uuid, 'bd35db49-b8f7-5a7d-af60-aca555107308'::uuid, 'b45ce1b4-088b-5645-aca8-a8606adf9bd3'::uuid, 'prevention', 'Stop at the written limit for Backer seams taped continuous: Visual inspection: inspect 100% of seam length', NULL::integer, 'procedural'),
    ('f3c1319c-cb1a-5197-a0e4-63eb34f1c92b'::uuid, 'de474e52-940f-53d1-ae28-2bead9c92228'::uuid, 'cbbe6e75-27e9-5273-a3c7-c3afb3f18c33'::uuid, 'prevention', 'Stop at the written limit for Seam plane flush with panel: Dimensional / flatness measurement: straightedge across 3 seams per room', NULL::integer, 'procedural'),
    ('3b6d3269-cee7-55c7-ab12-7934e9c07ea8'::uuid, '38c80d8a-0dc0-5e0a-a0a2-d682a158c0dd'::uuid, '937332bd-c4e5-593d-ae99-88ade6b8deaa'::uuid, 'prevention', 'Stop at the written limit for Balanced cut plan on floor: Dimensional / flatness measurement: dry-lay one full row with spacers', NULL::integer, 'procedural'),
    ('5184a0d3-8852-5eb3-a550-54c7766098c3'::uuid, '5f2b2591-2ba7-52c1-a23b-3dd12c479a08'::uuid, 'c7603300-a22a-5876-afa9-a56665a1804c'::uuid, 'prevention', 'Stop at the written limit for Square reference lines snapped: Dimensional / flatness measurement: 3-4-5 or laser square check at the origin', NULL::integer, 'procedural'),
    ('3bff2f86-5d70-50cc-a6ea-c00b2f8b316d'::uuid, 'ddcbf59f-5142-55b0-a5e2-ba9e33fe5d6b'::uuid, 'f825e81d-c12a-5b54-ada3-11aca1996aa2'::uuid, 'prevention', 'Stop at the written limit for Perimeter cuts meet half-tile min: Dimensional / flatness measurement: list cut sizes on the layout sketch', NULL::integer, 'procedural'),
    ('d497ec9b-48e7-52a2-a7e2-fa39ddb728cf'::uuid, '3968515c-eea3-5e8b-a627-0752e611fb23'::uuid, 'bb7169e9-c39a-5f6c-aa68-8d9d6eb670e8'::uuid, 'prevention', 'Stop at the written limit for Cuts dry-fit at joint width: Sample / frequency check: dry-fit 100% of show-wall cuts and every L-cut / notch before setting that piece.', NULL::integer, 'procedural'),
    ('020e0fea-51ff-5b7c-a05f-59ce982bc14f'::uuid, 'cac7faaa-8164-5d6f-a97e-c1713a23e6f8'::uuid, '355a2102-f75c-523b-a31a-91ecb4bb2cd2'::uuid, 'prevention', 'Stop at the written limit for Cut edges within joint hide: Visual inspection: raking light on every show cut', NULL::integer, 'procedural'),
    ('ada57fd0-8d57-5791-aa19-f750220792ac'::uuid, '4aaf3348-595c-5ab9-acb8-7216b270cd72'::uuid, '2e705842-d5ee-5941-aedf-064447fae10e'::uuid, 'prevention', 'Stop at the written limit for Cut matches layout mark: Dimensional / flatness measurement: tape every cut against the mark before dry-fit', NULL::integer, 'procedural'),
    ('2478e9fb-d061-555b-a573-2553dc381a0b'::uuid, '2a9b9df1-e852-5200-a0e2-cb4dd4c4e03b'::uuid, '0bd1fb29-0bc5-5542-a0ea-0b8fee391de7'::uuid, 'prevention', 'Stop at the written limit for Mortar mixed and slaked to spec: Sample / frequency check: verify water measure every bag', NULL::integer, 'procedural'),
    ('aa5b181c-1475-58ab-a218-c9bfd629e2a5'::uuid, '3d47e548-f403-5e3b-aec6-0cbd97dce478'::uuid, '24dbb699-f5ab-5dd4-ac95-d32b1bfd00ea'::uuid, 'prevention', 'Stop at the written limit for Mortar contact area proven: Sample / frequency check: lift the first tile of every batch and one additional tile per 50 sq ft', NULL::integer, 'procedural'),
    ('bb61ac6d-90ad-5189-a3c4-a28fad095644'::uuid, '7e94d666-c27d-571b-afb5-7b3a5a17cebe'::uuid, '76e6503a-1112-572b-a30f-7d311d032961'::uuid, 'prevention', 'Stop at the written limit for Mortar class matched to tile: Visual inspection: confirm bag ANSI designation against tile size before first mix', NULL::integer, 'procedural'),
    ('f1e685d4-3fcb-57b4-a0ca-3f0fd5c84a62'::uuid, 'e39c6c5f-0d69-5ca9-aa15-7e82dce4d02c'::uuid, '4ac9b7d6-dbec-51bf-a4c0-872d8e0d0db8'::uuid, 'prevention', 'Stop at the written limit for Tile set to layout and joints: Dimensional / flatness measurement: measure 5 joints per 50 sq ft with a tape', NULL::integer, 'procedural'),
    ('7a1d2547-5ad8-5a4b-aa26-5449f2a383db'::uuid, 'c278ca04-bd67-52f6-a7e4-b13b59d629a6'::uuid, '0fd360c1-f73b-5341-aaae-1b458817e9ba'::uuid, 'prevention', 'Stop at the written limit for Lippage inside limit while plastic: Dimensional / flatness measurement: fingertip and straightedge on shared edges every 10-15 tiles', NULL::integer, 'procedural'),
    ('8e9f3da5-63b7-50a2-aa6c-43b3efe003f5'::uuid, '0f63d079-e374-5498-a265-4f16d82be560'::uuid, 'e7d4454f-3e2a-5986-aa9c-b10f8f8b4027'::uuid, 'prevention', 'Stop at the written limit for EJ171 joints left open in bed: Visual inspection: inspect 100% of marked soft-joint lines after setting', NULL::integer, 'procedural'),
    ('b4f57150-9b2f-52b6-ab12-d16ee26c21a4'::uuid, 'ea8563ae-4a70-5563-aff2-d36209f5b8d9'::uuid, '2cc82288-dce0-58ba-acba-b8e27a32fc4f'::uuid, 'prevention', 'Stop at the written limit for Clips seated on shared edges: Sample / frequency check: count clips on 10 consecutive shared edges per 50 sq ft against the pack spacing.', NULL::integer, 'procedural'),
    ('45b41cb6-a13b-557d-a6b5-6ee13d169025'::uuid, '8b215dc5-005a-55a1-abd7-a6ba9d2ea9bc'::uuid, 'a5de86dc-9235-5aab-a756-219e1d519217'::uuid, 'prevention', 'Stop at the written limit for Adjacent faces flush under tension: Dimensional / flatness measurement: check every clipped edge before mortar skins', NULL::integer, 'procedural'),
    ('400e13de-956b-5a31-aa51-2c193ea4519d'::uuid, '675b2792-a633-5c41-a64e-9740d543f4fe'::uuid, '5035aab9-19fc-530b-ac1d-111aa1838efb'::uuid, 'prevention', 'Stop at the written limit for Joint width held after tension: Dimensional / flatness measurement: measure 5 clipped joints per 50 sq ft after tension', NULL::integer, 'procedural'),
    ('83d3b85a-176b-5e14-ad81-b6aba5811e2a'::uuid, 'e67f50c9-1775-5204-a4a0-0656636007ff'::uuid, '5729de8b-e72f-5f0c-a847-afb7b0461335'::uuid, 'prevention', 'Stop at the written limit for Field inside lippage and flatness: Dimensional / flatness measurement: 4 ft straightedge on both diagonals and along each wall', NULL::integer, 'procedural'),
    ('b773b109-bf57-5d23-ad1c-259bfde0bc6b'::uuid, '15f5a129-d619-56a9-a5da-b3a2de63ef2b'::uuid, 'f7a50ed2-907b-5a6f-a751-72381293aab9'::uuid, 'prevention', 'Stop at the written limit for Coverage sample meets ANSI limits: Sample / frequency check: lift 1 tile per 50 sq ft plus any suspect area', NULL::integer, 'procedural'),
    ('982ceeaf-c7af-5ca5-ae6b-29b8f222bf5c'::uuid, '86d3f080-7cd0-5ecc-a5cb-bb888a79c3e8'::uuid, '34c02119-faee-51b6-a10b-7e1884b4f72c'::uuid, 'prevention', 'Stop at the written limit for Corrections done while plastic: Short functional check: maintain a punch-list', NULL::integer, 'procedural'),
    ('af6fcc53-8b9f-56b7-aa5c-3ef7cd689d7c'::uuid, '1532e470-55fd-55f0-abc7-d107f115455e'::uuid, '498391ac-9e01-5a1f-a867-019f327128fa'::uuid, 'prevention', 'Stop at the written limit for Thinset cure window complete: Hold / soak / flood / pressure test: record set-finish time, selected sheet hours, and room temperature', NULL::integer, 'procedural'),
    ('86e1237e-c09b-5984-acba-c346626a5262'::uuid, '89cd6216-58a4-5f9f-a99c-09a482c7518b'::uuid, '98507a58-e215-54ca-a49d-7b6d528bf9e0'::uuid, 'prevention', 'Stop at the written limit for Joints clear to full depth: Sample / frequency check: probe depth with a spacer or knife every 5 ft of joint plus all perimeter runs', NULL::integer, 'procedural'),
    ('b15f8831-9c6f-55c0-a0bf-f19bc6da1c4f'::uuid, '20dc9298-e5c7-56c3-a0d8-bf5e5dea547f'::uuid, 'b7ee13ed-5559-5481-a2be-faeb4cf22d6d'::uuid, 'prevention', 'Stop at the written limit for Joint surfaces dry and dust free: Visual inspection: vacuum 100% of joints', NULL::integer, 'procedural'),
    ('7350228b-45a2-51c1-a36f-0f3f59a8a437'::uuid, 'b2753e92-d153-50ac-a6e4-163c8edb2478'::uuid, '7474c824-fe43-539b-ad6a-828b18717789'::uuid, 'prevention', 'Stop at the written limit for Joints packed full depth: Sample / frequency check: after packing, probe 1 joint per 10 sq ft with a margin trowel tip', NULL::integer, 'procedural'),
    ('a6075579-636c-574f-af70-db9bce2e5d42'::uuid, 'b35b714b-0c3f-527c-ae21-7d906edf114b'::uuid, '486a2602-8bb0-58d9-a49b-3d594581e2e5'::uuid, 'prevention', 'Stop at the written limit for Bulk residue off the faces: Visual inspection: time the cleanup window from first placement', NULL::integer, 'procedural'),
    ('8d305c21-a005-55c5-abdc-e7604a4ebf47'::uuid, '1f55e67c-7abb-5cdd-aaf2-1b3c47e8711f'::uuid, 'c7eb8710-ffcc-5f8c-a16c-c806a95be10b'::uuid, 'prevention', 'Stop at the written limit for EJ171 joints kept free of grout: Visual inspection: inspect 100% of soft-joint lines before haze wash', NULL::integer, 'procedural'),
    ('c4aaa4b1-c039-5025-ae07-a2a6354d191c'::uuid, '1abc66af-04d2-5112-abdb-4bd559ade3af'::uuid, 'f0b55b1c-d7a7-57b7-a3cd-6be49003834e'::uuid, 'prevention', 'Stop at the written limit for Faces clean; joints uniform: Visual inspection: raking light across each wall-facing field', NULL::integer, 'procedural'),
    ('83c9deed-10be-564c-a74b-12c94f9ae538'::uuid, 'a9b29a1a-6ab7-5df5-aef3-7516b484316f'::uuid, 'd5c02fb4-f923-5f91-a942-aeee34edcec9'::uuid, 'prevention', 'Stop at the written limit for Grout dry through joint depth: Hold / soak / flood / pressure test: log wash-finish time and selected sheet hours', NULL::integer, 'procedural'),
    ('2e8d1199-4a0b-5704-a2f4-b996f828f0ce'::uuid, 'b5d33bac-38f0-5f70-a4ea-abdc31654db1'::uuid, 'c5a7e239-822c-5be9-ab23-986c9f182116'::uuid, 'prevention', 'Stop at the written limit for Grout joints repel water: Short functional check: place 5 water drops on joints (entry, center, far wall, wet zone if any, random)', NULL::integer, 'procedural'),
    ('3e4b31ba-acc9-5791-a1fc-59c39d015784'::uuid, '6b3981a8-232b-583c-a922-cf4be4e59fc2'::uuid, '86697bad-84d7-5a73-a486-a4e46492e42b'::uuid, 'prevention', 'Stop at the written limit for Tile faces free of sealer film: Visual inspection: raking light plus cloth wipe at entry, center, and far wall within the wipe window on the sealer sheet.', NULL::integer, 'procedural'),
    ('16fbc09d-ae7e-5579-ac30-8b224ecf8ca3'::uuid, 'b16b97ce-de98-5abb-aab4-b06bbd2bab0d'::uuid, 'a4d28a12-ccde-52f4-a5c5-576a61bf583e'::uuid, 'prevention', 'Stop at the written limit for Field passes raking-light plane: Dimensional / flatness measurement: raking light along each wall', NULL::integer, 'procedural'),
    ('0fd6fc31-4bbd-5903-ad65-5b131562d046'::uuid, '9772d1df-657c-5461-afb8-74d0649b4da2'::uuid, '1df49fce-1343-578c-aae5-8654022697cb'::uuid, 'prevention', 'Stop at the written limit for Joints and cuts within tolerance: Dimensional / flatness measurement: measure joint width at start, mid, and end of each first-seen wall', NULL::integer, 'procedural'),
    ('54548dd4-d371-5e54-ac7c-5ab3f7c3603f'::uuid, 'd66fb8c2-8967-54ce-a47f-6a732653f192'::uuid, 'a1a10dfe-4e67-5c65-a2f4-61051efb3107'::uuid, 'prevention', 'Stop at the written limit for Movement joints open and sealed: Visual inspection: inspect 100% of soft joints', NULL::integer, 'procedural'),
    ('e3052f05-dc83-5cdf-a192-a5b470b047ae'::uuid, '42ce1520-65ba-522d-a28c-c90b252870c2'::uuid, 'bd38d643-97fd-59b0-a2fe-7c21793c767e'::uuid, 'prevention', 'Stop at the written limit for Haze and sealer film cleared: Visual inspection: cloth wipe three zones per room', NULL::integer, 'procedural')
  ) AS v(id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength)
  LOOP
    INSERT INTO public.pfmea_controls (
      id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength
    ) VALUES (
      r.id, r.failure_mode_id, r.cause_id, r.control_type, r.control_description, r.detection_score, r.control_strength
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      cause_id = EXCLUDED.cause_id,
      control_type = EXCLUDED.control_type,
      control_description = EXCLUDED.control_description,
      detection_score = EXCLUDED.detection_score,
      control_strength = EXCLUDED.control_strength,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
    ('23bc35ea-cbb9-5ae4-a211-85bb1a12fcb3'::uuid, '09f0e824-0fdc-55c6-a6cd-96cd985f6883'::uuid, '60f3a7fe-4394-5ff1-a4d3-093a34c20a41'::uuid, 'detection', 'Visual inspection: walk 100% of the field under bright light; reject any bond breaker patch larger than a coin. Wipe test at 4 corners plus center.', 4, NULL),
    ('ca7858b1-02a3-5ee1-a10c-e0446a893370'::uuid, 'aee4fbaf-9cfa-50ea-af50-30dfc32f2570'::uuid, '8a25cfc3-52b8-5b14-ae45-49cb5eb910bd'::uuid, 'detection', 'Dimensional / flatness measurement: 8 ft or longer straightedge on a 10 ft grid plus doorways; log gap with feeler gauge or marked shim; sample every bay and each change of plane.', 6, NULL),
    ('d7ae8900-5bb0-548d-aa7c-1169d3205540'::uuid, 'fe5174a9-b7e4-5474-aa02-5914a1c90454'::uuid, 'd4b70f82-624b-5dfa-af8f-71d9e533bf5e'::uuid, 'detection', 'Sample / frequency check: one moisture reading per room (or per slab pour) when the product sheet requires RH/MVER; attach the selected limit and measured value to the plan.', 6, NULL),
    ('047c7f56-3eb2-59a6-a986-729555bc96f4'::uuid, 'c23529ef-0645-5574-a468-5ca589aeae70'::uuid, 'd873eeee-8fa1-58ab-a3ee-4de45bf0f193'::uuid, 'detection', 'Short functional check: heel-drop / bounce walk on 2 ft grid; mark and quarantine soft spots. Confirm recorded moisture <= selected sheet limit before cover.', 6, NULL),
    ('ee40e283-c635-5850-a7b7-aa8e02fc3e09'::uuid, 'ce2462c4-3700-5165-a055-bdc2925ef4fc'::uuid, '6fb7406d-21ed-5752-aff2-6cb03e9e02c3'::uuid, 'detection', 'Sample / frequency check: weigh or measure water for every bag; reject any batch that receives water after slake or exceeds pot life.', 4, NULL),
    ('f48ac579-f47b-5564-ab43-89ac5e29910c'::uuid, 'be59494b-049b-5a5a-a57c-068589a199f6'::uuid, '0c3875c5-938b-5c66-a221-293239e3fb1b'::uuid, 'detection', 'Visual inspection: fingertip on ridge tops every 10 sq ft; if skinning started, scrape and recomb fresh mortar before placing sheet.', 4, NULL),
    ('318b3875-f4ae-54eb-a200-0b9fdc3095bd'::uuid, '71e4e141-601b-5eca-a770-c5c8c329a5eb'::uuid, 'e3a4d6ab-9b89-5c58-acd7-c50e357172dc'::uuid, 'detection', 'Sample / frequency check: lift a 1 sq ft corner after embed on the first sheet and again every 50 sq ft; photograph contact face.', 6, NULL),
    ('9896aa55-b10a-5f23-a8fd-b50f18e84752'::uuid, '7681a1f3-239b-5de6-ac1f-3399e4ae9ea8'::uuid, '058ceecd-45b9-5e24-ac6c-a0328e2049e9'::uuid, 'detection', 'Sample / frequency check: lift check first sheet + every 50 sq ft; measure seam overlap at 3 seams per room against the print; probe corners with a blunt tool for hollow spots.', 6, NULL),
    ('4b99e5dd-b3c3-516d-a733-0a24b5ba8e58'::uuid, 'a153ae2f-7717-5481-a944-66d68ab74d61'::uuid, '0c3ad324-7123-51ce-a469-96a1f1ae2c00'::uuid, 'detection', 'Dimensional / flatness measurement: tape every cut strip at walls and openings; reject any strip <2 in (or the print minimum if stricter).', 4, NULL),
    ('2408ab89-55ae-50d6-a562-46bd484275e8'::uuid, 'b530a9f1-90ab-576f-a617-979bcb8fdd93'::uuid, 'af86912f-b4db-5b29-a608-ee9150ed2081'::uuid, 'detection', 'Dimensional / flatness measurement: check gaps with a 1/8 in spacer or feeler at mid-span of each joint and at corners.', 4, NULL),
    ('344f512f-d83b-5706-af72-b330f37d005c'::uuid, 'cedf6f48-2c4a-566e-a276-b70a5e4f8c4f'::uuid, 'faf2c8a3-2404-5239-a51f-6b79a9cb4aa7'::uuid, 'detection', 'Visual inspection: mark subfloor joints before setting backer; verify offset at every backer end joint before fastening.', 4, NULL),
    ('1b08150b-1568-507a-a61f-194e4b7eeaa1'::uuid, 'be55bd7c-4cfc-5c5c-a48e-1ee9fc71303c'::uuid, 'bd4bb7d2-a6f5-56df-a175-8cd432a66f4e'::uuid, 'detection', 'Sample / frequency check: count fasteners in one 2 ft x 2 ft patch per panel against the printed schedule; reject any under-count or proud/broken head.', 4, NULL),
    ('8831c228-14f4-5c08-a9b4-e301a1ca16e9'::uuid, 'aaf287f0-b6a3-515e-ade3-261ed196499f'::uuid, '1da5693f-e2de-5f1f-a2d9-77cc6a557ed8'::uuid, 'detection', 'Dimensional / flatness measurement: straightedge across panel centers and seams after fastening; log max gap.', 4, NULL),
    ('706bdbbc-d5fe-5ee2-a118-b465f6e3242f'::uuid, 'bd35db49-b8f7-5a7d-af60-aca555107308'::uuid, 'b45ce1b4-088b-5645-aca8-a8606adf9bd3'::uuid, 'detection', 'Visual inspection: inspect 100% of seam length; reject any un-taped segment longer than 1 in or tape not centered +/-1/2 in on the joint.', 4, NULL),
    ('f311285b-fef8-5418-aa5a-9cc2e0cfd754'::uuid, 'de474e52-940f-53d1-ae28-2bead9c92228'::uuid, 'cbbe6e75-27e9-5273-a3c7-c3afb3f18c33'::uuid, 'detection', 'Dimensional / flatness measurement: straightedge across 3 seams per room; feeler-gauge any shoulder; skim high spots before tile.', 4, NULL),
    ('bfdb2df2-0330-5509-afa0-a00dff9bd6de'::uuid, '38c80d8a-0dc0-5e0a-a0a2-d682a158c0dd'::uuid, '937332bd-c4e5-593d-ae99-88ade6b8deaa'::uuid, 'detection', 'Dimensional / flatness measurement: dry-lay one full row with spacers; measure both end cuts; rewrite start line if either cut is under the half-tile / plan minimum.', 4, NULL),
    ('1a9aae29-cd8f-5853-a9ac-fa06d58c495f'::uuid, '5f2b2591-2ba7-52c1-a23b-3dd12c479a08'::uuid, 'c7603300-a22a-5876-afa9-a56665a1804c'::uuid, 'detection', 'Dimensional / flatness measurement: 3-4-5 or laser square check at the origin; measure offset from the read wall at 0 and 10 ft.', 4, NULL),
    ('a07f4278-06d1-5454-a8da-b905e8c6ae8e'::uuid, 'ddcbf59f-5142-55b0-a5e2-ba9e33fe5d6b'::uuid, 'f825e81d-c12a-5b54-ada3-11aca1996aa2'::uuid, 'detection', 'Dimensional / flatness measurement: list cut sizes on the layout sketch; verify each first-seen wall cut before mortar.', 4, NULL),
    ('0f323319-127f-5db8-a836-8890439431da'::uuid, '3968515c-eea3-5e8b-a627-0752e611fb23'::uuid, 'bb7169e9-c39a-5f6c-aa68-8d9d6eb670e8'::uuid, 'detection', 'Sample / frequency check: dry-fit 100% of show-wall cuts and every L-cut / notch before setting that piece.', 4, NULL),
    ('45cedbdb-e1f5-5d53-a9ea-139d7c6ca7b8'::uuid, 'cac7faaa-8164-5d6f-a97e-c1713a23e6f8'::uuid, '355a2102-f75c-523b-a31a-91ecb4bb2cd2'::uuid, 'detection', 'Visual inspection: raking light on every show cut; fingernail pass along the cut edge; reject or recut pieces that catch beyond joint width.', 4, NULL),
    ('f421cd9e-700d-52d3-a6d4-da7ed759630c'::uuid, '4aaf3348-595c-5ab9-acb8-7216b270cd72'::uuid, '2e705842-d5ee-5941-aedf-064447fae10e'::uuid, 'detection', 'Dimensional / flatness measurement: tape every cut against the mark before dry-fit; recut if outside 1/32 in.', 4, NULL),
    ('409cdf99-e9fd-5ca4-aeae-6bc267ed8c71'::uuid, '2a9b9df1-e852-5200-a0e2-cb4dd4c4e03b'::uuid, '0bd1fb29-0bc5-5542-a0ea-0b8fee391de7'::uuid, 'detection', 'Sample / frequency check: verify water measure every bag; discard any batch that skins in the bucket or exceeds pot life.', 4, NULL),
    ('07900d3f-b842-591f-ac02-7a0c559005b3'::uuid, '3d47e548-f403-5e3b-aec6-0cbd97dce478'::uuid, '24dbb699-f5ab-5dd4-ac95-d32b1bfd00ea'::uuid, 'detection', 'Sample / frequency check: lift the first tile of every batch and one additional tile per 50 sq ft; photograph the back; reset with fresh mortar if below limit.', 6, NULL),
    ('d6f7d674-a556-532f-a737-e67f834d436a'::uuid, '7e94d666-c27d-571b-afb5-7b3a5a17cebe'::uuid, '76e6503a-1112-572b-a30f-7d311d032961'::uuid, 'detection', 'Visual inspection: confirm bag ANSI designation against tile size before first mix; quarantine wrong class bags from the set area.', 4, NULL),
    ('dc28d13e-752f-5081-ad3a-c2ed4ca44b60'::uuid, 'e39c6c5f-0d69-5ca9-aa15-7e82dce4d02c'::uuid, '4ac9b7d6-dbec-51bf-a4c0-872d8e0d0db8'::uuid, 'detection', 'Dimensional / flatness measurement: measure 5 joints per 50 sq ft with a tape; verify offset on every other row for large-format running bond.', 4, NULL),
    ('ca66ac09-233d-57ad-a407-7567115ab863'::uuid, 'c278ca04-bd67-52f6-a7e4-b13b59d629a6'::uuid, '0fd360c1-f73b-5341-aaae-1b458817e9ba'::uuid, 'detection', 'Dimensional / flatness measurement: fingertip and straightedge on shared edges every 10-15 tiles; measure warpage on a dry tile from the lot before judging.', 6, NULL),
    ('c39902f0-99d2-5b36-ad5f-23a96f94c76e'::uuid, '0f63d079-e374-5498-a265-4f16d82be560'::uuid, 'e7d4454f-3e2a-5986-aa9c-b10f8f8b4027'::uuid, 'detection', 'Visual inspection: inspect 100% of marked soft-joint lines after setting; scrape any bridging thinset before cure.', 4, NULL),
    ('02b7edd0-0307-52bf-aed7-c07b65220587'::uuid, 'ea8563ae-4a70-5563-aff2-d36209f5b8d9'::uuid, '2cc82288-dce0-58ba-acba-b8e27a32fc4f'::uuid, 'detection', 'Sample / frequency check: count clips on 10 consecutive shared edges per 50 sq ft against the pack spacing.', 4, NULL),
    ('74607dcc-cb0d-5f59-abbd-ed746ec8ef5f'::uuid, '8b215dc5-005a-55a1-abd7-a6ba9d2ea9bc'::uuid, 'a5de86dc-9235-5aab-a756-219e1d519217'::uuid, 'detection', 'Dimensional / flatness measurement: check every clipped edge before mortar skins; re-tension or reset tiles that exceed the limit.', 4, NULL),
    ('427eccbb-742c-5f8b-a100-44ac06f9213b'::uuid, '675b2792-a633-5c41-a64e-9740d543f4fe'::uuid, '5035aab9-19fc-530b-ac1d-111aa1838efb'::uuid, 'detection', 'Dimensional / flatness measurement: measure 5 clipped joints per 50 sq ft after tension; release and reset if squeezed beyond +/-1/16 in.', 4, NULL),
    ('7d593e41-8679-508f-a624-dffbce11633c'::uuid, 'e67f50c9-1775-5204-a4a0-0656636007ff'::uuid, '5729de8b-e72f-5f0c-a847-afb7b0461335'::uuid, 'detection', 'Dimensional / flatness measurement: 4 ft straightedge on both diagonals and along each wall; fingertip on every other shared edge in a 10-tile sample per 50 sq ft.', 4, NULL),
    ('99808530-dd51-5ddf-ae86-c195da50af4b'::uuid, '15f5a129-d619-56a9-a5da-b3a2de63ef2b'::uuid, 'f7a50ed2-907b-5a6f-a751-72381293aab9'::uuid, 'detection', 'Sample / frequency check: lift 1 tile per 50 sq ft plus any suspect area; photograph backs; reset below-limit tiles before skin-over.', 6, NULL),
    ('7da9e5ff-090f-5989-ab58-872edc8a56b4'::uuid, '86d3f080-7cd0-5ecc-a5cb-bb888a79c3e8'::uuid, '34c02119-faee-51b6-a10b-7e1884b4f72c'::uuid, 'detection', 'Short functional check: maintain a punch-list; each item marked corrected with time stamp before open time expires.', 6, NULL),
    ('edbe020f-9fea-5379-ae28-5c3a728b9475'::uuid, '1532e470-55fd-55f0-abc7-d107f115455e'::uuid, '498391ac-9e01-5a1f-a867-019f327128fa'::uuid, 'detection', 'Hold / soak / flood / pressure test: record set-finish time, selected sheet hours, and room temperature; block access until elapsed hours meet the gate; spot tap-test for hollow tiles before opening joints.', 6, NULL),
    ('22da4aaa-2954-57b4-a5f1-ec51948d8ae0'::uuid, '89cd6216-58a4-5f9f-a99c-09a482c7518b'::uuid, '98507a58-e215-54ca-a49d-7b6d528bf9e0'::uuid, 'detection', 'Sample / frequency check: probe depth with a spacer or knife every 5 ft of joint plus all perimeter runs; clean any shallow segment before mixing grout.', 4, NULL),
    ('e199e39e-eb13-56c9-a46e-03d011c351a3'::uuid, '20dc9298-e5c7-56c3-a0d8-bf5e5dea547f'::uuid, 'b7ee13ed-5559-5481-a2be-faeb4cf22d6d'::uuid, 'detection', 'Visual inspection: vacuum 100% of joints; cloth wipe at 4 field locations plus each wet-area zone.', 4, NULL),
    ('95b9febe-7632-5087-a1d1-18d7ef1b8078'::uuid, 'b2753e92-d153-50ac-a6e4-163c8edb2478'::uuid, '7474c824-fe43-539b-ad6a-828b18717789'::uuid, 'detection', 'Sample / frequency check: after packing, probe 1 joint per 10 sq ft with a margin trowel tip; repack any void before cleanup hardens.', 6, NULL),
    ('44b79d39-fce2-5eaa-a45c-82634cebec76'::uuid, 'b35b714b-0c3f-527c-ae21-7d906edf114b'::uuid, '486a2602-8bb0-58d9-a49b-3d594581e2e5'::uuid, 'detection', 'Visual inspection: time the cleanup window from first placement; reject any area where residue has stiffened on the face before the first sponge pass.', 4, NULL),
    ('ba204461-1364-5468-a951-c93c5607698b'::uuid, '1f55e67c-7abb-5cdd-aaf2-1b3c47e8711f'::uuid, 'c7eb8710-ffcc-5f8c-a16c-c806a95be10b'::uuid, 'detection', 'Visual inspection: inspect 100% of soft-joint lines before haze wash; remove any grout intrusion immediately.', 4, NULL),
    ('1e7eaca7-e30a-55e7-a2ba-d360957c3919'::uuid, '1abc66af-04d2-5112-abdb-4bd559ade3af'::uuid, 'f0b55b1c-d7a7-57b7-a3cd-6be49003834e'::uuid, 'detection', 'Visual inspection: raking light across each wall-facing field; cloth wipe at entry, center, and far wall; joint depth check on 5 joints per room.', 4, NULL),
    ('f1212fae-2b81-520d-a892-6259dab31ae3'::uuid, 'a9b29a1a-6ab7-5df5-aef3-7516b484316f'::uuid, 'd5c02fb4-f923-5f91-a942-aeee34edcec9'::uuid, 'detection', 'Hold / soak / flood / pressure test: log wash-finish time and selected sheet hours; run plastic-sheet test overnight or >=2 h at center and near an exterior wall; do not seal if moisture appears.', 6, NULL),
    ('78d58c16-2646-58d8-ad5a-41e236d609e2'::uuid, 'b5d33bac-38f0-5f70-a4ea-abdc31654db1'::uuid, 'c5a7e239-822c-5be9-ab23-986c9f182116'::uuid, 'detection', 'Short functional check: place 5 water drops on joints (entry, center, far wall, wet zone if any, random); reject and recoats if a joint darkens within 2 minutes.', 6, NULL),
    ('34c1d57b-9a3b-5606-a14d-6dc60e778925'::uuid, '6b3981a8-232b-583c-a922-cf4be4e59fc2'::uuid, '86697bad-84d7-5a73-a486-a4e46492e42b'::uuid, 'detection', 'Visual inspection: raking light plus cloth wipe at entry, center, and far wall within the wipe window on the sealer sheet.', 4, NULL),
    ('7eef565d-2662-5976-ad88-46b38c8bde27'::uuid, 'b16b97ce-de98-5abb-aab4-b06bbd2bab0d'::uuid, 'a4d28a12-ccde-52f4-a5c5-576a61bf583e'::uuid, 'detection', 'Dimensional / flatness measurement: raking light along each wall; credit-card / feeler check on 10 shared edges per 50 sq ft.', 4, NULL),
    ('ab85e462-ec13-56b4-a650-1332b0f7ccdd'::uuid, '9772d1df-657c-5461-afb8-74d0649b4da2'::uuid, '1df49fce-1343-578c-aae5-8654022697cb'::uuid, 'detection', 'Dimensional / flatness measurement: measure joint width at start, mid, and end of each first-seen wall; fingernail pass on every show cut.', 4, NULL),
    ('a67c5c8b-6a3b-507f-ab3c-f8c3aa3a0030'::uuid, 'd66fb8c2-8967-54ce-a47f-6a732653f192'::uuid, 'a1a10dfe-4e67-5c65-a2f4-61051efb3107'::uuid, 'detection', 'Visual inspection: inspect 100% of soft joints; probe for grout bridges; confirm sealant presence and tooling.', 6, NULL),
    ('b3d2b51e-688c-5ba1-a736-5ace692e4968'::uuid, '42ce1520-65ba-522d-a28c-c90b252870c2'::uuid, 'bd38d643-97fd-59b0-a2fe-7c21793c767e'::uuid, 'detection', 'Visual inspection: cloth wipe three zones per room; raking-light scan of each zone before release.', 4, NULL)
  ) AS v(id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength)
  LOOP
    INSERT INTO public.pfmea_controls (
      id, failure_mode_id, cause_id, control_type, control_description, detection_score, control_strength
    ) VALUES (
      r.id, r.failure_mode_id, r.cause_id, r.control_type, r.control_description, r.detection_score, r.control_strength
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      cause_id = EXCLUDED.cause_id,
      control_type = EXCLUDED.control_type,
      control_description = EXCLUDED.control_description,
      detection_score = EXCLUDED.detection_score,
      control_strength = EXCLUDED.control_strength,
      updated_at = now();
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
    ('4a615da4-321e-56e3-a65b-86215534c1a8'::uuid, 'aee4fbaf-9cfa-50ea-af50-30dfc32f2570'::uuid, 'Change the method: stop setting, correct to the numeric gate for out-ci-flat, and re-verify before continuing the field.', 'Installer', NULL, 'open', NULL),
    ('514943ff-4575-5b38-a13b-c12dff8344a0'::uuid, '7681a1f3-239b-5de6-ac1f-3399e4ae9ea8'::uuid, 'Change the method: stop setting, correct to the numeric gate for out-mem-bond, and re-verify before continuing the field.', 'Installer', NULL, 'open', NULL),
    ('0231421e-7fb2-5429-ac44-daafb9114b25'::uuid, '3d47e548-f403-5e3b-aec6-0cbd97dce478'::uuid, 'Change the method: stop setting, correct to the numeric gate for out-ts-cov, and re-verify before continuing the field.', 'Installer', NULL, 'open', NULL),
    ('0cd9ae8d-0d4b-5766-ab00-8655d6606ecc'::uuid, 'c278ca04-bd67-52f6-a7e4-b13b59d629a6'::uuid, 'Change the method: stop setting, correct to the numeric gate for out-pl-lip, and re-verify before continuing the field.', 'Installer', NULL, 'open', NULL),
    ('cc392c56-4854-53bc-a744-5873a876417a'::uuid, '1532e470-55fd-55f0-abc7-d107f115455e'::uuid, 'Change the method: stop setting, correct to the numeric gate for out-pg-cure, and re-verify before continuing the field.', 'Installer', NULL, 'open', NULL)
  ) AS v(id, failure_mode_id, recommended_action, responsible_person, target_completion_date, status, completion_notes)
  LOOP
    INSERT INTO public.pfmea_action_items (
      id, failure_mode_id, recommended_action, responsible_person, target_completion_date, status, completion_notes
    ) VALUES (
      r.id, r.failure_mode_id, r.recommended_action, r.responsible_person, r.target_completion_date, r.status, r.completion_notes
    )
    ON CONFLICT (id) DO UPDATE SET
      failure_mode_id = EXCLUDED.failure_mode_id,
      recommended_action = EXCLUDED.recommended_action,
      responsible_person = EXCLUDED.responsible_person,
      target_completion_date = EXCLUDED.target_completion_date,
      status = EXCLUDED.status,
      completion_notes = EXCLUDED.completion_notes,
      updated_at = now();
  END LOOP;

  SELECT count(*)::integer INTO v_count
  FROM public.pfmea_failure_modes
  WHERE project_id = v_project_id
    AND id IN ('09f0e824-0fdc-55c6-a6cd-96cd985f6883'::uuid, 'aee4fbaf-9cfa-50ea-af50-30dfc32f2570'::uuid, 'fe5174a9-b7e4-5474-aa02-5914a1c90454'::uuid, 'c23529ef-0645-5574-a468-5ca589aeae70'::uuid, 'ce2462c4-3700-5165-a055-bdc2925ef4fc'::uuid, 'be59494b-049b-5a5a-a57c-068589a199f6'::uuid, '71e4e141-601b-5eca-a770-c5c8c329a5eb'::uuid, '7681a1f3-239b-5de6-ac1f-3399e4ae9ea8'::uuid, 'a153ae2f-7717-5481-a944-66d68ab74d61'::uuid, 'b530a9f1-90ab-576f-a617-979bcb8fdd93'::uuid, 'cedf6f48-2c4a-566e-a276-b70a5e4f8c4f'::uuid, 'be55bd7c-4cfc-5c5c-a48e-1ee9fc71303c'::uuid, 'aaf287f0-b6a3-515e-ade3-261ed196499f'::uuid, 'bd35db49-b8f7-5a7d-af60-aca555107308'::uuid, 'de474e52-940f-53d1-ae28-2bead9c92228'::uuid, '38c80d8a-0dc0-5e0a-a0a2-d682a158c0dd'::uuid, '5f2b2591-2ba7-52c1-a23b-3dd12c479a08'::uuid, 'ddcbf59f-5142-55b0-a5e2-ba9e33fe5d6b'::uuid, '3968515c-eea3-5e8b-a627-0752e611fb23'::uuid, 'cac7faaa-8164-5d6f-a97e-c1713a23e6f8'::uuid, '4aaf3348-595c-5ab9-acb8-7216b270cd72'::uuid, '2a9b9df1-e852-5200-a0e2-cb4dd4c4e03b'::uuid, '3d47e548-f403-5e3b-aec6-0cbd97dce478'::uuid, '7e94d666-c27d-571b-afb5-7b3a5a17cebe'::uuid, 'e39c6c5f-0d69-5ca9-aa15-7e82dce4d02c'::uuid, 'c278ca04-bd67-52f6-a7e4-b13b59d629a6'::uuid, '0f63d079-e374-5498-a265-4f16d82be560'::uuid, 'ea8563ae-4a70-5563-aff2-d36209f5b8d9'::uuid, '8b215dc5-005a-55a1-abd7-a6ba9d2ea9bc'::uuid, '675b2792-a633-5c41-a64e-9740d543f4fe'::uuid, 'e67f50c9-1775-5204-a4a0-0656636007ff'::uuid, '15f5a129-d619-56a9-a5da-b3a2de63ef2b'::uuid, '86d3f080-7cd0-5ecc-a5cb-bb888a79c3e8'::uuid, '1532e470-55fd-55f0-abc7-d107f115455e'::uuid, '89cd6216-58a4-5f9f-a99c-09a482c7518b'::uuid, '20dc9298-e5c7-56c3-a0d8-bf5e5dea547f'::uuid, 'b2753e92-d153-50ac-a6e4-163c8edb2478'::uuid, 'b35b714b-0c3f-527c-ae21-7d906edf114b'::uuid, '1f55e67c-7abb-5cdd-aaf2-1b3c47e8711f'::uuid, '1abc66af-04d2-5112-abdb-4bd559ade3af'::uuid, 'a9b29a1a-6ab7-5df5-aef3-7516b484316f'::uuid, 'b5d33bac-38f0-5f70-a4ea-abdc31654db1'::uuid, '6b3981a8-232b-583c-a922-cf4be4e59fc2'::uuid, 'b16b97ce-de98-5abb-aab4-b06bbd2bab0d'::uuid, '9772d1df-657c-5461-afb8-74d0649b4da2'::uuid, 'd66fb8c2-8967-54ce-a47f-6a732653f192'::uuid, '42ce1520-65ba-522d-a28c-c90b252870c2'::uuid);

  IF v_count <> 47 THEN
    RAISE EXCEPTION 'Expected % deterministic failure modes, found %.', 47, v_count;
  END IF;

  RAISE NOTICE 'Tile Flooring step 9 FM chain upserted for % outputs.', v_count;
END
$migration$;

-- ##########################################################################
-- FROM 20261207190003_tile-flooring_pfmea_second_pass_audit.sql
-- ##########################################################################

-- Closing audit: Tile Flooring outputs + PFMEA second pass.

DO $migration$
DECLARE
  v_project_id uuid;
  v_gaps text[] := ARRAY[]::text[];
  v_row record;
  v_out_n integer;
  v_req_n integer;
BEGIN
  SELECT id INTO v_project_id
  FROM public.projects
  WHERE id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid OR public_key = 'tile-flooring'
  ORDER BY CASE WHEN id = '373adcbf-0a8c-42e9-9bcb-b135c8ddbfd0'::uuid THEN 0 ELSE 1 END
  LIMIT 1;
  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'Tile Flooring Installation root project not found.';
  END IF;

  -- Every owned output has a requirement
  FOR v_row IN
    SELECT os.step_title, o->>'id' AS output_id, o->>'name' AS output_name,
           o->>'requirement' AS requirement, o->>'qualityChecks' AS qchecks,
           os.step_type
    FROM public.operation_steps os
    JOIN public.phase_operations po ON po.id = os.operation_id
    JOIN public.project_phases pp ON pp.id = po.phase_id
    CROSS JOIN LATERAL jsonb_array_elements(os.outputs) o
    WHERE pp.project_id = v_project_id
    AND coalesce(pp.is_standard, false) IS NOT TRUE
    AND coalesce(pp.is_linked, false) IS NOT TRUE
    AND pp.source_phase_id IS NULL
    AND pp.source_project_id IS NULL
  LOOP
    IF v_row.requirement IS NULL OR btrim(v_row.requirement) = '' THEN
      v_gaps := array_append(v_gaps, format('%s / %s: empty requirement', v_row.step_title, v_row.output_id));
    END IF;
    IF v_row.step_type IN ('quality_control_scaled', 'quality_control_non_scaled')
       AND coalesce(v_row.qchecks, '') !~* '^(Visual inspection|Dimensional / flatness measurement|Sample / frequency check|Short functional check|Hold / soak / flood / pressure test)' THEN
      v_gaps := array_append(v_gaps, format('%s / %s: QC qualityChecks missing catalog method', v_row.step_title, v_row.output_id));
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.pfmea_requirements req
      WHERE req.project_id = v_project_id
        AND req.operation_step_id IN (
          SELECT os2.id FROM public.operation_steps os2 WHERE os2.id IN (
            SELECT os3.id FROM public.operation_steps os3
            JOIN public.phase_operations po3 ON po3.id = os3.operation_id
            JOIN public.project_phases pp3 ON pp3.id = po3.phase_id
            WHERE pp3.project_id = v_project_id
    AND coalesce(pp3.is_standard, false) IS NOT TRUE
    AND coalesce(pp3.is_linked, false) IS NOT TRUE
    AND pp3.source_phase_id IS NULL
    AND pp3.source_project_id IS NULL AND os3.step_title = v_row.step_title
          )
        )
        AND req.output_id = v_row.output_id
    ) THEN
      -- simpler: match by output_id alone on project
      IF NOT EXISTS (
        SELECT 1 FROM public.pfmea_requirements req
        WHERE req.project_id = v_project_id AND req.output_id = v_row.output_id
      ) THEN
        v_gaps := array_append(v_gaps, format('%s / %s: no PFMEA requirement', v_row.step_title, v_row.output_id));
      END IF;
    END IF;
  END LOOP;

  -- Orphan requirements
  FOR v_row IN
    SELECT req.output_id, os.step_title
    FROM public.pfmea_requirements req
    JOIN public.operation_steps os ON os.id = req.operation_step_id
    WHERE req.project_id = v_project_id
      AND req.output_id IS NOT NULL
      AND jsonb_typeof(os.outputs) = 'array'
      AND NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(os.outputs) o WHERE o->>'id' = req.output_id
      )
  LOOP
    v_gaps := array_append(v_gaps, format('%s: requirement orphan output %s', v_row.step_title, v_row.output_id));
  END LOOP;

  -- Chain completeness for owned requirements
  FOR v_row IN
    SELECT req.id AS req_id, req.output_id, os.step_title
    FROM public.pfmea_requirements req
    JOIN public.operation_steps os ON os.id = req.operation_step_id
    JOIN public.phase_operations po ON po.id = os.operation_id
    JOIN public.project_phases pp ON pp.id = po.phase_id
    WHERE req.project_id = v_project_id AND pp.project_id = v_project_id
    AND coalesce(pp.is_standard, false) IS NOT TRUE
    AND coalesce(pp.is_linked, false) IS NOT TRUE
    AND pp.source_phase_id IS NULL
    AND pp.source_project_id IS NULL
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.pfmea_failure_modes fm WHERE fm.requirement_id = v_row.req_id) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: requirement has no failure mode', v_row.step_title, v_row.output_id));
      CONTINUE;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.pfmea_failure_modes fm
      JOIN public.pfmea_potential_effects e ON e.failure_mode_id = fm.id
      WHERE fm.requirement_id = v_row.req_id
    ) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: FM missing effect', v_row.step_title, v_row.output_id));
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.pfmea_failure_modes fm
      JOIN public.pfmea_potential_causes c ON c.failure_mode_id = fm.id
      WHERE fm.requirement_id = v_row.req_id
    ) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: FM missing cause', v_row.step_title, v_row.output_id));
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.pfmea_failure_modes fm
      JOIN public.pfmea_controls ctl ON ctl.failure_mode_id = fm.id AND ctl.control_type = 'prevention'
      WHERE fm.requirement_id = v_row.req_id
    ) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: FM missing prevention control', v_row.step_title, v_row.output_id));
    END IF;
  END LOOP;

  -- High lines need action items (S>=9 and O>=4 on quality table)
  FOR v_row IN
    SELECT fm.id AS fm_id, os.step_title, req.output_id, fm.severity_score, c.occurrence_score
    FROM public.pfmea_failure_modes fm
    JOIN public.pfmea_requirements req ON req.id = fm.requirement_id
    JOIN public.operation_steps os ON os.id = fm.operation_step_id
    JOIN public.phase_operations po ON po.id = os.operation_id
    JOIN public.project_phases pp ON pp.id = po.phase_id
    JOIN public.pfmea_potential_causes c ON c.failure_mode_id = fm.id
    WHERE fm.project_id = v_project_id AND pp.project_id = v_project_id
    AND coalesce(pp.is_standard, false) IS NOT TRUE
    AND coalesce(pp.is_linked, false) IS NOT TRUE
    AND pp.source_phase_id IS NULL
    AND pp.source_project_id IS NULL
      AND fm.severity_score >= 9 AND c.occurrence_score >= 4
  LOOP
    IF NOT EXISTS (SELECT 1 FROM public.pfmea_action_items a WHERE a.failure_mode_id = v_row.fm_id) THEN
      v_gaps := array_append(v_gaps, format('%s / %s: High FM missing action item', v_row.step_title, v_row.output_id));
    END IF;
  END LOOP;

  SELECT
    (SELECT count(*) FROM public.operation_steps os
      JOIN public.phase_operations po ON po.id = os.operation_id
      JOIN public.project_phases pp ON pp.id = po.phase_id
      CROSS JOIN LATERAL jsonb_array_elements(os.outputs) o
      WHERE pp.project_id = v_project_id
    AND coalesce(pp.is_standard, false) IS NOT TRUE
    AND coalesce(pp.is_linked, false) IS NOT TRUE
    AND pp.source_phase_id IS NULL
    AND pp.source_project_id IS NULL),
    (SELECT count(*) FROM public.pfmea_requirements req
      JOIN public.operation_steps os ON os.id = req.operation_step_id
      JOIN public.phase_operations po ON po.id = os.operation_id
      JOIN public.project_phases pp ON pp.id = po.phase_id
      WHERE req.project_id = v_project_id AND pp.project_id = v_project_id
    AND coalesce(pp.is_standard, false) IS NOT TRUE
    AND coalesce(pp.is_linked, false) IS NOT TRUE
    AND pp.source_phase_id IS NULL
    AND pp.source_project_id IS NULL)
  INTO v_out_n, v_req_n;

  IF v_out_n <> v_req_n THEN
    v_gaps := array_append(v_gaps, format('output/requirement count mismatch: outputs=%s requirements=%s', v_out_n, v_req_n));
  END IF;

  IF array_length(v_gaps, 1) IS NOT NULL THEN
    RAISE EXCEPTION E'Tile Flooring outputs/PFMEA second pass failed:\n  %', array_to_string(v_gaps, E'\n  ');
  END IF;

  RAISE NOTICE 'Tile Flooring outputs/PFMEA second pass audit passed (% outputs, % requirements).', v_out_n, v_req_n;
END
$migration$;
