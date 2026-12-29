# Many runs

Each run is a computer of its own, one of GitHub's free runners (4 processors, 16 GB), with a fresh virtax on it. [The run](../test/repeat.mjs) films three scenes with a wrong deposit in the second, goes back, films the second again, and lets the third replay itself. It passes only if the balance is right, what was only in memory and what was half typed came back, scene 1's film is untouched, and the joined video plays cleanly and does not jump.

The slowest film to close matters because virtax waits for it before a capture, but for ten seconds at most. A copy's memory is what the computer had less of five seconds after the copy had started and answered: one that goes on working will take more.

The runs: [0.1.25](https://github.com/ibnweb3/pickup/actions/runs/52494310651), [0.1.26](https://github.com/ibnweb3/pickup/actions/runs/52494273668).

## virtax 0.1.25

25 of 25 runs passed.

| Run | Result | Go back | Film scene 2 again | Scene 3 replays | Slowest film to close | First machine, MiB | A copy, MiB |
| - | - | - | - | - | - | - | - |
| 1 | passed | 0.5 s | 4.1 s | 3.0 s | 0.6 s | 1587 | 73 |
| 2 | passed | 0.9 s | 5.1 s | 4.2 s | 1.0 s | 1515 | 130 |
| 3 | passed | 0.5 s | 4.2 s | 3.1 s | 0.7 s | 1601 | 109 |
| 4 | passed | 0.9 s | 4.9 s | 4.3 s | 0.7 s | 1506 | 79 |
| 5 | passed | 0.8 s | 5.5 s | 4.2 s | 0.6 s | 1723 | 52 |
| 6 | passed | 1.0 s | 5.8 s | 4.2 s | 1.2 s | 1678 | 148 |
| 7 | passed | 0.9 s | 5.0 s | 4.2 s | 1.1 s | 1754 | 132 |
| 8 | passed | 0.9 s | 5.7 s | 4.3 s | 1.7 s | 1889 | 58 |
| 9 | passed | 0.9 s | 4.8 s | 4.5 s | 1.0 s | 1559 | 140 |
| 10 | passed | 0.9 s | 5.7 s | 4.2 s | 1.0 s | 1471 | 109 |
| 11 | passed | 0.7 s | 5.9 s | 5.0 s | 1.8 s | 1804 | 88 |
| 12 | passed | 0.9 s | 5.7 s | 4.5 s | 0.6 s | 1999 | 99 |
| 13 | passed | 0.5 s | 4.2 s | 3.1 s | 0.6 s | 1626 | 126 |
| 14 | passed | 0.9 s | 5.7 s | 4.1 s | 1.1 s | 1594 | 135 |
| 15 | passed | 0.7 s | 6.1 s | 6.7 s | 2.1 s | 1763 | 85 |
| 16 | passed | 0.8 s | 5.9 s | 6.4 s | 1.8 s | 1850 | 76 |
| 17 | passed | 1.0 s | 5.7 s | 6.5 s | 2.0 s | 1778 | 78 |
| 18 | passed | 0.9 s | 4.8 s | 4.2 s | 0.9 s | 1566 | 118 |
| 19 | passed | 0.8 s | 5.1 s | 4.3 s | 1.0 s | 1575 | 122 |
| 20 | passed | 0.5 s | 4.2 s | 3.1 s | 0.6 s | 1255 | 47 |
| 21 | passed | 0.8 s | 5.8 s | 4.4 s | 1.1 s | 1787 | 93 |
| 22 | passed | 0.7 s | 5.3 s | 4.1 s | 0.5 s | 1896 | 89 |
| 23 | passed | 0.8 s | 5.1 s | 4.1 s | 1.1 s | 1612 | 118 |
| 24 | passed | 0.5 s | 4.1 s | 3.1 s | 0.7 s | 1632 | 113 |
| 25 | passed | 0.9 s | 5.3 s | 4.1 s | 1.2 s | 1542 | 114 |
| Lowest |  | 0.5 s | 4.1 s | 3.0 s | 0.5 s | 1255 | 47 |
| Middle |  | 0.8 s | 5.3 s | 4.2 s | 1.0 s | 1626 | 109 |
| Highest |  | 1.0 s | 6.1 s | 6.7 s | 2.1 s | 1999 | 148 |

## virtax 0.1.26

25 of 25 runs passed.

| Run | Result | Go back | Film scene 2 again | Scene 3 replays | Slowest film to close | First machine, MiB | A copy, MiB |
| - | - | - | - | - | - | - | - |
| 1 | passed | 0.8 s | 5.6 s | 8.0 s | 4.0 s | 1440 | 72 |
| 2 | passed | 0.6 s | 5.2 s | 6.3 s | 1.8 s | 1568 | 85 |
| 3 | passed | 0.9 s | 5.5 s | 7.8 s | 2.7 s | 1895 | 90 |
| 4 | passed | 0.8 s | 6.0 s | 8.8 s | 3.4 s | 1898 | 61 |
| 5 | passed | 0.9 s | 5.6 s | 8.1 s | 2.7 s | 2059 | 127 |
| 6 | passed | 1.0 s | 5.3 s | 8.5 s | 3.6 s | 1862 | 79 |
| 7 | passed | 0.9 s | 5.4 s | 8.2 s | 5.0 s | 1564 | 104 |
| 8 | passed | 1.1 s | 5.5 s | 7.6 s | 4.2 s | 1645 | 96 |
| 9 | passed | 0.8 s | 5.4 s | 8.2 s | 2.9 s | 1835 | 85 |
| 10 | passed | 0.8 s | 5.3 s | 7.9 s | 3.9 s | 1653 | 109 |
| 11 | passed | 0.8 s | 5.8 s | 7.5 s | 4.2 s | 1514 | 79 |
| 12 | passed | 0.5 s | 4.1 s | 3.3 s | 0.8 s | 1623 | 103 |
| 13 | passed | 0.9 s | 5.2 s | 8.3 s | 3.0 s | 1916 | 40 |
| 14 | passed | 1.0 s | 5.5 s | 9.5 s | 3.4 s | 1779 | 128 |
| 15 | passed | 0.7 s | 5.4 s | 8.0 s | 3.0 s | 1689 | 79 |
| 16 | passed | 1.2 s | 5.1 s | 8.4 s | 3.4 s | 1406 | 112 |
| 17 | passed | 0.7 s | 5.5 s | 8.7 s | 3.3 s | 1784 | 49 |
| 18 | passed | 0.8 s | 5.4 s | 8.8 s | 4.5 s | 1538 | 104 |
| 19 | passed | 0.8 s | 5.4 s | 7.8 s | 4.7 s | 1436 | 66 |
| 20 | passed | 0.6 s | 5.2 s | 6.5 s | 1.7 s | 1800 | 69 |
| 21 | passed | 0.9 s | 5.3 s | 8.6 s | 4.5 s | 1538 | 62 |
| 22 | passed | 0.7 s | 5.4 s | 7.2 s | 4.4 s | 1453 | 97 |
| 23 | passed | 0.6 s | 5.5 s | 8.3 s | 2.8 s | 1838 | 76 |
| 24 | passed | 0.7 s | 5.3 s | 6.4 s | 1.8 s | 1986 | 56 |
| 25 | passed | 0.9 s | 5.6 s | 9.9 s | 4.0 s | 1873 | 86 |
| Lowest |  | 0.5 s | 4.1 s | 3.3 s | 0.8 s | 1406 | 40 |
| Middle |  | 0.8 s | 5.4 s | 8.1 s | 3.4 s | 1689 | 85 |
| Highest |  | 1.2 s | 6.0 s | 9.9 s | 5.0 s | 2059 | 128 |

## What failed before

An earlier Pickup passed [25 of 25](https://github.com/ibnweb3/pickup/actions/runs/52475121529) on 0.1.25 and [5 of 25](https://github.com/ibnweb3/pickup/actions/runs/52477375421) on 0.1.26. Its encoder left nearly all its work for the end of a film, and took about 150 MB of new memory then. On 0.1.26 the first use of memory after a capture was about six times slower on these runners, so closing a film could take more than ten seconds. virtax went on without the answer, and Pickup said that nothing had been filmed.

Two things changed: the encoder now works on each picture as it comes, and whoever asks for a film that is still being closed waits for it. Pickup's own films still close faster on 0.1.25, so that is the version it installs.

One [later run](https://github.com/ibnweb3/pickup/actions/runs/52486717263) stopped because a button had not come within three seconds. Pickup now waits eight, and looks again right before it clicks.
