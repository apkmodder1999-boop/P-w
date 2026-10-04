# Study Panda Companion

Here are all the APIs used by studypanda.xyz:

Base API — `https://api.pimaxer.in/v2`

| Purpose | Endpoint |

|---|---|

| Batches list | `https://rarestudy.github.io/rarestudy/batches.json` (static JSON, not pimaxer) |

| Batch details (subjects list) | `GET /v2/batches/{batchId}/details` |

| Topics (per subject) | `GET /v2/batches/{batchId}/subject/{subjectId}/topics` |

| Lectures / Videos list | `GET /v2/batches/{batchId}/subject/{subjectId}/content?page=1&contentType=Videos&tag={topicId}` |

| Notes | `GET /v2/batches/{batchId}/subject/{subjectId}/content?page=1&contentType=Notes&tag={topicId}` |

| DPPs (DPP Notes/PDFs) | `GET /v2/batches/{batchId}/subject/{subjectId}/content?page=1&contentType=DppNotes&tag={topicId}` |

| Tests | `GET /v2/batches/{batchId}/subject/{subjectId}/content?page=1&contentType=Test&tag={topicId}` |

| Generic content list | `GET /v2/batches/{batchId}/subject/{subjectId}/content?page=1&contentType={type}&tag={topicId}` |

Video playback (HLS proxy / DRM helper)

- `https://flat-moon-3350.bhanuyadav.workers.dev/?batchId={batchId}&subjectId=ABC&childId={lectureId}`

- HLS.js: `https://cdn.jsdelivr.net/npm/hls.js`

Frontend route flow (mirrors the API)

```

/batches

  → /batches/{batchId}                          (details)

  → /batches/{batchId}/subject/{subjectId}      (topics)

  → …/topic/{topicId}                            (content list: videos/notes/dpp/test)

  → …/lecture/{lectureId}                        (player)

```

The `contentType` param is the switch for lectures / notes / DPPs / tests / batch content list. Known values: `Videos`, `Notes`, `DppNotes`, `Test`.

if some api lrft ectract from studypanda.xyz and create a website

take overview of ui only from lite.learntopper.in

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/bad62219-1dff-4d98-a392-c8d87aba6931).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
