# FreeTube portable builds

Builds the latest FreeTube development code for Windows x64 every 2 days, with these patches:

- `portable-mode.patch`: keeps all data in a `data` folder next to `FreeTube.exe`
- `touch-zoom.patch`: pinch to zoom in full screen

Download the zip from the Releases page. To update, close FreeTube and extract the new zip over the old folder.

To import data from an installed FreeTube, run `import-from-freetube.bat` once.
