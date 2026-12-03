// Builds assets/template/, the empty databases a blank stick starts from.
// - exportLibrary.db: Rekordbox's own file with every row removed. rbox 0.3.2's OneLibrary.create() writes a schema
//   its own ORM can't read back, so the schema has to come from a real Rekordbox export.
// - export.pdb + exportExt.pdb: created fresh by rbox, so no page of the source stick survives.
// Usage: bun scripts/make-template.ts <PIONEER/rekordbox of a real Rekordbox export>
// ⚠️ Deleted rows stay in exportLibrary.db's free pages until the file is VACUUMed with its SQLCipher key
//    (rbox has no vacuum call). VACUUM it before publishing the template.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { OneLibrary, DeviceLibrary } from "rbox-js";

const src = process.argv[2];
const out = `${import.meta.dir}/../assets/template`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(`${src}/exportLibrary.db`, `${out}/exportLibrary.db`);

const one = new OneLibrary(out);
const ids = new DeviceLibrary(src).getContents().map((c) => c.id); // the PDB reads every row; some OneLibrary rows don't
one.deletePlaylists(one.getPlaylists().filter((p) => p.parentId === 0).map((p) => p.id));
for (const h of one.getHistories()) one.deleteHistory(h.id);
for (const t of one.getMyTags().filter((t) => t.parentId === 0)) one.deleteMyTag(t.id);
for (const id of ids) one.deleteContent(id);
for (const a of one.getAlbums()) one.deleteAlbum(a.id);
for (const a of one.getArtists()) one.deleteArtist(a.id);
for (const g of one.getGenres()) one.deleteGenre(g.id);
for (const l of one.getLabels()) one.deleteLabel(l.id);
for (const k of one.getKeys()) one.deleteKey(k.id);
for (const i of one.getImages()) one.deleteImage(i.id);
const p = one.getFirstProperty()!; p.numberOfContents = 0; one.updateProperty(p);
one.close();

DeviceLibrary.create(out, { date: new Date().toISOString().slice(0, 10), deviceName: "", myTagMasterDbId: p.myTagMasterDbid }).save();

const o2 = new OneLibrary(out), d2 = new DeviceLibrary(out);
console.log("one:", o2.getContents().length, o2.getPlaylists().length, o2.getArtists().length, "| pdb:", d2.getContents().length, d2.getPlaylists().length);
