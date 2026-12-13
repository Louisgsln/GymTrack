# Orbit exercise photography

Images from [Free Exercise DB](https://github.com/yuhonas/free-exercise-db/tree/eeaaab2f1ce627b2f543fc0ca3f4d7b2c13548d9), by yuhonas and contributors. See [the upstream license](./LICENSE.md). The project credits the original [wrkout/exercises.json](https://github.com/wrkout/exercises.json) dataset.

The application bundles reference photos as mobile JPEG assets. Each movement has two views where available. Six movements have identical source images and ship with a single view. The numbers identify the order in the source dataset. Orbit’s own exercises keep their original identifiers and are linked only where a corresponding movement is available. Custom exercise photos stay separate.

The versioned files work without a runtime CDN. To rebuild, run `node scripts/import-exercise-db.mjs /path/to/free-exercise-db/dist/exercises.json` against the pinned checkout. Make Sharp 0.34.5 available to Node and run `node --experimental-strip-types scripts/prepare-exercise-photos.cjs /path/to/free-exercise-db` from the repository root. Format the generated TypeScript with Prettier. The photo builder uses the matching table from the first command so unused variants stay out of the app.
