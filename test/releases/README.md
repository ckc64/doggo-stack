# Kept builds

`doggo-stack-0.1.0-alpha.1.mjs.gz` is the bundle of the first pre-release, as it was built from the git tag `v0.1.0-alpha.1`. The tests of `update` start from it, so that they need no tags and no network (S-052). It was never published.

It is compressed, so that no linter, formatter or test run takes it for a source file. `test/helpers/releases.ts` unpacks it and checks its hash. To make it again from the tag, in a folder of its own:

```sh
npm ci && npm run build && gzip -n -9 -c dist/doggo-stack.mjs
```
