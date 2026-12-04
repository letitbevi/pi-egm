# Development

Source is under `src/`, independent of Pi's optional subagent example changes.
The repository and archive include pinned development dependencies and `npm-shrinkwrap.json`
(npm excludes `package-lock.json` from archives). No Pi source checkout is needed:

```sh
npm ci --ignore-scripts
npm run check
node --test test/*.test.mjs
```

Tests use real child processes and Pi's resource loader with deterministic JSON
responses, no paid model calls. Development uses Pi 1.8.0; runtime compatibility
is also checked on Pi 1.5.2. The development lock does not upgrade the user's Pi.
Pack without lifecycle scripts: `npm pack --ignore-scripts`.
Run a live review separately using your configured model, and verify the saved
raw reports and isolation evidence before distributing changes.

## Sources and updates

The unchanged EGM runtime bundle is pinned to commit
`c01b71c8cdd099c96a403743a0c18f29e1d2f738` from
https://github.com/google/elephant-goldfish-model (Apache-2.0).
It is not an official Google or Pi integration. See [third-party notices](../THIRD_PARTY_NOTICES.md).
Update the bundle deliberately and rerun installation and live review checks;
`pi update` does not modify a local directory package. To update a GitHub
installation, run `pi update git:github.com/letitbevi/pi-egm`.

[Back to README](../README.md)
