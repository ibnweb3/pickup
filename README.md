# Pickup

One scene of your software demo went wrong. Pickup takes the whole running app back to just before it, you film that scene again, and the scenes after it film themselves.

I build software for hackathons, and after hours of building I spend hours more on the demo video. One mistake changes the app and spoils every scene that follows. Pickup is for that evening.

**[Watch the demo video](https://youtu.be/FDSJWgCsEPo)** (2:43). Built on [virtax](https://virtax.dev) for its Holiday Hackathon.

| The deposit should have been 500 | Redo, 0.9 seconds later |
| - | - |
| ![Pickup's page with the app showing a balance of 5,000 after three filmed scenes](docs/page/wrong.jpg) | ![The app back at a balance of 0, with "A new laptop" still typed in its box, and the last scene marked "Will replay itself"](docs/page/back.jpg) |

The balance is 0 again, the words that were half typed are still in their box, and the rate, which the app keeps only in its memory, is the same.

## How it goes

1. Click through a scene in the live picture of your app. Nothing is filmed yet.
2. Press **Film this scene**. Pickup goes back to before your first click and films a clean take of what you did.
3. Something wrong in scene 2? Press **Redo this scene**. The app is back to that moment, and once scene 2 is filmed again, the later scenes replay themselves.
4. If a later scene no longer fits, Pickup stops there and says why, and you do that one by hand.

![Pickup stopped at scene 3: the app says "Save at least 100 before you set a goal", and Pickup shows that as the reason](docs/page/stopped.jpg)

One scene can also be filmed in several versions at the same time, each with its own whole video. Everything the page does is a JSON call to `/api/…`, so a script or an agent can do it too.

![Two versions of one scene, 250 and 750, filmed at the same time, with the second one playing](docs/page/versions.jpg)

## What is new

- **You go back, not start over.** Nothing is reset, seeded or scripted again: the redo starts from the running app as it was, memory and half-typed words included.
- **Only the scene you redo needs you.** Later scenes replay your own clicks and typing on the new state, and each one is checked as it replays.
- **It does not hide a scene that no longer fits.** It stops there and gives the app's own words as the reason.
- **Two machines can go back as one,** which is what lets Pickup film itself.

## How it uses virtax

- **A point before every scene.** The app, its database, the browser and anything half typed are kept at one instant.
- **A machine from that point** for every retake, and for every version filmed at the same time. The old points stay, so the old take can be put back.
- **Sleep.** The main machine hibernates while copies are filmed, which leaves the worker room for them.
- **A guest service with hooks.** `before-capture` ends the film and puts it on the disk, so no copy wakes up in the middle of one. `after-start-from-point` tells the stage it is a copy.
- **No egress.** A filmed app cannot reach anything that a retake could not take back.
- **A host service, the one door out.** An app that drives machines of its own asks for them there, and the worker says which machine is asking.

## Pickup films itself

Pickup is a web app too, so [it films its own page](test/itself.mjs) while that page films another app. The page runs in a machine without internet and asks for the app's machine [through the door](door/door.mjs). Going back then has to take both machines back, or the page would show an app that has moved on: [each point of the one includes a point of the other](studio/within.mjs).

It also filmed the demo video: after the animated opening, every scene is Pickup's, filmed on virtax in 1920 by 1080 ([run 1](https://github.com/ibnweb3/pickup/actions/runs/52553644681), [run 2](https://github.com/ibnweb3/pickup/actions/runs/52556665038)). One scene did not show what it should, so only that one was done again, from the point before it. The voice, music, zooms and labels were added afterwards.

## Does it work every time?

25 of 25 runs passed on virtax 0.1.25, and 25 of 25 on 0.1.26, each on a fresh computer. On 0.1.25, which Pickup installs:

| | Lowest | Middle | Highest |
| - | - | - | - |
| Go back | 0.5 s | 0.8 s | 1.0 s |
| Film the scene again | 4.1 s | 5.3 s | 6.1 s |
| The next scene replays | 3.0 s | 4.2 s | 6.7 s |
| Memory the first machine takes | 1255 MiB | 1626 MiB | 1999 MiB |
| Memory a copy adds at first | 47 MiB | 109 MiB | 148 MiB |

The first try on 0.1.26 passed only 5 of 25. [Every run, and what was wrong](docs/runs.md).

## Film your own app

On a spare Linux server with Docker, Node, ffmpeg and jq, and the image your app already runs from:

```sh
./pickup my-app http://127.0.0.1:3000/
```

It installs virtax there, puts your app and a browser in one machine, and opens the page. Your app is not changed: it keeps its own system, files and start command, in any language. Put `FULL_HD=1` in front to film in 1920 by 1080 instead of 1280 by 720.

It works for web apps that run in one Linux container, database included. The machine has no internet, because a payment or an email cannot be taken back by going back, so an app that needs outside services needs stand-ins for them in its container. A drop-down's own list and the browser's own pop-ups are not in the picture: pop-ups are answered with OK.

## Try it without a server

`npm ci && npm test` films the sample app on your own computer, with ffmpeg and Chromium (`CHROME=` its path), and `node test/page-here.mjs` opens the page the same way. There the machines start again instead of being copied, so this shows the filming and not virtax: whatever the app kept in memory is lost. The workflow [virtax](.github/workflows/virtax.yml) runs [the test on real virtax](test/virtax.mjs).

## Made with AI

The code was written with an AI coding assistant, directed by me. The voice in the demo video is AI-generated too.
