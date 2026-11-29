import test from "node:test";
import assert from "node:assert/strict";
import { WORLD_DATABASE } from "../src/data/world-database.js";
import {
  createPortraitAssignment,
  derivePortraitFeatures,
  getPortraitAssetId,
  hashIdentity,
  portraitRegionForPlayer,
  validatePortraitAssignments,
  PORTRAIT_LIBRARY_VERSION,
  PORTRAIT_RENDER_STYLE
} from "../src/data/player-portrait-catalog.js";
import { derivePortraitSeed, getPortraitProfile } from "../src/ui/player-portrait.js";

function clubById(clubId) {
  return WORLD_DATABASE.clubs.find((club) => club.id === clubId);
}

test("all world players receive a unique, complete portrait asset identity", () => {
  const assignments = WORLD_DATABASE.players.map((player) => ({
    ...player,
    ...createPortraitAssignment(player, clubById(player.clubId))
  }));
  const validation = validatePortraitAssignments(assignments);
  assert.equal(validation.valid, true, validation.errors.join(" "));
  assert.equal(new Set(assignments.map((player) => player.portraitAssetId)).size, 48);
});

test("portrait identities and visual profiles remain stable independent of object order", () => {
  const player = WORLD_DATABASE.players[9];
  const club = clubById(player.clubId);
  const first = createPortraitAssignment(player, club);
  const reordered = createPortraitAssignment({ ...player }, { ...club });
  assert.deepEqual(first, reordered);
  assert.equal(getPortraitAssetId(player.id), first.portraitAssetId);
  assert.equal(getPortraitAssetId(player.id), getPortraitAssetId(player.id));
});

test("portrait catalog produces varied deterministic illustration traits", () => {
  const assignments = WORLD_DATABASE.players.map((player) => createPortraitAssignment(player, clubById(player.clubId)));
  assert.ok(new Set(assignments.map((item) => item.skin)).size >= 5);
  assert.ok(new Set(assignments.map((item) => item.hair)).size >= 4);
  assert.ok(new Set(assignments.map((item) => item.appearance.haircut)).size >= 4);
  assert.ok(new Set(assignments.map((item) => item.appearance.kitPattern)).size >= 3);
  assert.ok(new Set(assignments.map((item) => item.kit)).size >= 8);
});

test("portrait assignment requires a stable player ID and defaults safely without a club color", () => {
  assert.throws(() => createPortraitAssignment({ name: "No ID" }), /معرف ثابت/);
  const assignment = createPortraitAssignment({ id: "test-player", age: 20 });
  assert.equal(assignment.kit, "#344d78");
  assert.equal(assignment.portraitAssetId, "portrait-test-player");
});


test("portrait catalog rejects an asset ID or seed that belongs to another player", () => {
  const player = WORLD_DATABASE.players[0];
  const valid = createPortraitAssignment(player, clubById(player.clubId));
  const wrongAsset = { ...player, ...valid, portraitAssetId: "portrait-another-player" };
  assert.equal(validatePortraitAssignments([wrongAsset]).valid, false);

  const wrongSeed = { ...player, ...valid, portraitSeed: valid.portraitSeed + 1 };
  assert.equal(validatePortraitAssignments([wrongSeed]).valid, false);

  const unsupportedVersion = { ...player, ...valid, portraitVersion: 99 };
  assert.equal(validatePortraitAssignments([unsupportedVersion]).valid, false);
});

test("all 48 players have visually unique core portrait signatures", () => {
  const assignments = WORLD_DATABASE.players.map((player) => createPortraitAssignment(player, clubById(player.clubId)));
  const signatures = assignments.map((item) => [
    item.skin,
    item.hair,
    item.appearance.haircut,
    item.appearance.faceShape,
    item.appearance.kitPattern
  ].join("|"));
  assert.equal(new Set(signatures).size, signatures.length);
});

test("portrait assignment includes all 13-layer features within allowed sets", () => {
  const assignments = WORLD_DATABASE.players.map((player) => ({
    ...player,
    ...createPortraitAssignment(player, clubById(player.clubId))
  }));
  for (const item of assignments) {
    const appearance = item.appearance;
    assert.ok(["small", "medium", "wide"].includes(appearance.nose), "nose: " + appearance.nose);
    assert.ok(["slight-smile", "neutral", "wide-smile", "serious"].includes(appearance.mouth));
    assert.ok(["thin", "medium", "thick"].includes(appearance.eyebrows));
    assert.ok(["normal", "narrow", "wide"].includes(appearance.eyeShape));
    assert.ok(["none", "headband", "earring"].includes(appearance.accessory));
    assert.ok(["round", "v", "polo"].includes(appearance.collar));
    assert.ok(["oval", "round", "angular", "square", "long"].includes(appearance.faceShape));
    assert.ok(["curly", "fade", "wavy", "short", "buzz", "long", "bald", "flat-top"].includes(appearance.haircut));
    assert.ok(["#f5d7b8", "#e8b88a", "#c68e5e", "#9c6b43", "#6f4423", "#4a2c17"].includes(item.skin));
  }
  assert.equal(validatePortraitAssignments(assignments).valid, true);
});

test("portrait age rules: no beard under 18, no bald under 26, grey hair only for 30+", () => {
  const young = createPortraitAssignment({ id: "age-17", age: 17, countryId: "country-eg" });
  assert.equal(young.appearance.facialHair, "none");
  for (let age = 16; age < 26; age += 1) {
    const assignment = createPortraitAssignment({ id: "age-" + age, age, countryId: "country-gb" });
    assert.notEqual(assignment.appearance.haircut, "bald", "age " + age);
  }
  const greyHaired = [];
  for (let index = 0; index < 200; index += 1) {
    const assignment = createPortraitAssignment({ id: "grey-check-" + index, age: 20 + (index % 10), countryId: "country-es" });
    if (assignment.hair === "#b6a27f") greyHaired.push(assignment);
  }
  // الأعمار في هذه العينة 20–29، فلا رمادي إطلاقًا قبل الثلاثين.
  assert.equal(greyHaired.length, 0);
});

test("portrait skin tones follow nationality weights (MENA darker on average)", () => {
  const tones = ["#f5d7b8", "#e8b88a", "#c68e5e", "#9c6b43", "#6f4423", "#4a2c17"];
  const mean = (region) => {
    const group = [];
    for (let index = 0; index < 60; index += 1) {
      const player = region === "mena"
        ? { id: "mena-" + index, age: 24, countryId: "country-eg" }
        : { id: "north-" + index, age: 24, countryId: "country-gb" };
      group.push(tones.indexOf(createPortraitAssignment(player).skin));
    }
    return group.reduce((sum, value) => sum + value, 0) / group.length;
  };
  assert.ok(mean("mena") > mean("north-europe"), "MENA mean=" + mean("mena") + " north=" + mean("north-europe"));
});

test("portrait validation rejects invalid new-layer values but tolerates missing ones", () => {
  const player = WORLD_DATABASE.players[0];
  const valid = createPortraitAssignment(player, clubById(player.clubId));
  const badNose = { ...player, ...valid, appearance: { ...valid.appearance, nose: "sunglasses" } };
  assert.equal(validatePortraitAssignments([badNose]).valid, false);
  const legacy = { ...player, ...valid, appearance: { ...valid.appearance } };
  delete legacy.appearance.nose;
  delete legacy.appearance.mouth;
  delete legacy.appearance.accessory;
  assert.equal(validatePortraitAssignments([legacy]).valid, true);
});

test("portrait library v2: new assignments carry version 2 and flat style", () => {
  assert.equal(PORTRAIT_LIBRARY_VERSION, 2);
  assert.equal(PORTRAIT_RENDER_STYLE, "flat");
  const assignment = createPortraitAssignment(WORLD_DATABASE.players[0], clubById(WORLD_DATABASE.players[0].clubId));
  assert.equal(assignment.portraitVersion, 2);
  assert.equal(assignment.portraitStyle, "flat");
  assert.equal(typeof assignment.appearance.hairSheen, "boolean");
});

test("portrait validation accepts legacy v1 records (version 1 / illustrated-pro)", () => {
  const player = WORLD_DATABASE.players[0];
  const current = createPortraitAssignment(player, clubById(player.clubId));
  const legacy = { ...player, ...current, portraitVersion: 1, portraitStyle: "illustrated-pro" };
  const validation = validatePortraitAssignments([legacy]);
  assert.equal(validation.valid, true, validation.errors.join(" "));
  const unknownStyle = { ...player, ...current, portraitStyle: "oil-painting" };
  assert.equal(validatePortraitAssignments([unknownStyle]).valid, false);
});

test("portrait derivation is unified: UI profile matches catalog assignment for the same seed", () => {
  const player = WORLD_DATABASE.players[5];
  const assignment = createPortraitAssignment(player, clubById(player.clubId));
  // لاعب بلا ملامح صريحة — الملف يُشتق من نفس المسار الموحّد.
  const bare = { id: player.id, age: player.age, countryId: player.countryId, role: player.role };
  const profile = getPortraitProfile(bare);
  // ألوان البشرة/الشعر/القميص تأتي من حقول اللاعب المخزّنة (أو الافتراضي
  // الثابت) كما في v1؛ الملامح المشتقة هي الموحّدة مع الكتالوج.
  assert.equal(profile.eyeColor, assignment.appearance.eyeColor);
  assert.equal(profile.faceShape, assignment.appearance.faceShape);
  assert.equal(profile.hairStyle, assignment.appearance.haircut);
  assert.equal(profile.facialHair, assignment.appearance.facialHair);
  assert.equal(profile.eyeShape, assignment.appearance.eyeShape);
  assert.equal(profile.nose, assignment.appearance.nose);
  assert.equal(profile.mouth, assignment.appearance.mouth);
  assert.equal(profile.eyebrows, assignment.appearance.eyebrows);
  assert.equal(profile.accessory, assignment.appearance.accessory);
  assert.equal(profile.collar, assignment.appearance.collar);
  assert.equal(profile.kitPattern, assignment.appearance.kitPattern);
  assert.equal(profile.hairSheen, assignment.appearance.hairSheen);
  // derivePortraitFeatures نفسها حتمية ومستقلة عن ترتيب الكائن.
  const first = derivePortraitFeatures(assignment.portraitSeed, { age: player.age, region: "mixed" });
  const second = derivePortraitFeatures(assignment.portraitSeed, { age: player.age, region: "mixed" });
  assert.deepEqual(first, second);
});

test("portrait seed hash is identical in catalog and UI (single FNV-1a source)", () => {
  for (const id of ["player-1", "demo-yassin-adel", "اختبار-لاعب"]) {
    assert.equal(derivePortraitSeed(id), hashIdentity(id));
  }
});

test("portrait regions cover every world-database country with overlapping weights", () => {
  for (const country of WORLD_DATABASE.countries) {
    const region = portraitRegionForPlayer({ countryId: country.id, country: country.nameAr });
    assert.notEqual(region, "mixed", country.id + " should map to a real region");
  }
  // مناطق جديدة خارج القاعدة — أوزان متداخلة، بلا ربط حتمي.
  assert.equal(portraitRegionForPlayer({ countryId: "country-ng" }), "sub-saharan");
  assert.equal(portraitRegionForPlayer({ countryId: "country-jp" }), "east-asia");
  assert.equal(portraitRegionForPlayer({ countryId: "country-xx" }), "mixed");
  assert.equal(portraitRegionForPlayer({ country: "نيجيريا" }), "sub-saharan");
});
