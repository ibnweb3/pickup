# Pickup

One scene of your software demo went wrong. Pickup takes the whole running app back to just before it, you film that scene again, and the scenes after it film themselves.

I build software for hackathons, and after hours of building I spend hours more on the demo video. One mistake changes the app and spoils every scene that follows. Pickup is for that evening.

Built on [virtax](https://virtax.dev) for its Holiday Hackathon. Work in progress: what has been shown to work is listed here, and nothing else is claimed.

## How it uses virtax

- **A point before every scene.** The app, its database, the browser and anything half typed are kept at one instant.
- **A machine from that point** for every retake. The first machine is left as it was.
- **A guest service with hooks.** `before-capture` ends the film and puts it on the disk, so no copy wakes up in the middle of one. `after-start-from-point` tells the stage it is a copy.
- **No egress.** A filmed app cannot reach anything that a retake could not take back.

## Try it

`npm ci && npm test` films the sample app on your own computer, with ffmpeg and Chromium (`CHROME=` its path). There the machines start again instead of being copied, so it tests the filming and not virtax. The workflow [virtax](.github/workflows/virtax.yml) runs [the test on real virtax](test/virtax.mjs).

## Made with AI

The code was written with an AI coding assistant, directed by me.
