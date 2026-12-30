# NADI: Solution report

Date: 31 December 2026
Status: **Direction approved by the report owner and by Harith, as reported by the report owner. Other members not yet recorded.**
Nothing in this report is built yet.

This repository is public. Do not add survey responses, personal data or security details to this file.

## 1. The decision in one page

**NADI helps a kampung make sure nobody is left behind in a flood.**

The siren warns everyone. Someone still has to find out who has not moved and who needs help.

Pitch line: *"MySiren beritahu air datang. NADI pastikan tiada siapa tertinggal."*

| | |
|---|---|
| Where | 2 or 3 kampung in Pasir Mas |
| Main user | Ketua kampung, with one named backup |
| Other users | Residents, families living away, rescuers such as APM |
| Core | Household check-in, help list, shelter information that opens offline |
| Not | A warning system, a replacement for 999, or a super app |

**This is a hypothesis.** No resident, ketua kampung or officer has confirmed it.

## 2. Why we are changing direction

- The government launched **MySiren**, a cell broadcast warning system, in November 2026. It needs no app. [1][2]
- I found no way for a third party to send through it. [2]
- We have no live official river data. The public flood API's newest reading is 23 February 2024 (checked 31 December 2026).
- Warnings alone do not move people. Residents stay because they fear losing belongings, are used to floods, or do not expect the water to rise so far. The study is from 2014. [3]
- Networks fail in big floods. In November 2024, 264 telecom towers in Kelantan were affected. [4]
- Flood victims already register at the relief centre (PPS) to get aid. [5] **NADI covers the time before that**, while people are still at home.

## 3. How it works

**Before flood season**
1. The ketua kampung adds households, with consent. Minimum fields: house, contact number, needs help to move.
2. Cattle and boat are optional fields.
3. The village keeps a printed copy.

**During a flood**
1. A resident taps **"Selamat"** or **"Perlu bantuan"**. No login wall before shelter information and 999.
2. With signal but no mobile data, the button opens a pre-written SMS.
3. The ketua kampung sees three groups: safe, needs help, no answer.
4. **"No answer" means go and check. It never means safe.**
5. The ketua kampung passes the help list to rescuers.

**After the season**
- Delete the status records. Ask households whether to stay registered.

## 4. What is relevant and what is only potential

| Idea | Verdict | Evidence |
|---|---|---|
| Household safe or need-help check-in | Exists elsewhere | Project Agap, Philippines. I read its README only. [6] |
| Village leader as key user | Potential, some support | Trusted local volunteers mattered in Bangladesh cyclone work. [7] Kelantan warnings have gone through village heads. [3] |
| Household list made before the flood | Caution | Japan keeps registers but individual plans lag behind. [8] A UK warden handbook advises against lists because they go stale (search summary only). |
| SMS fallback | Potential | Others have designed it. I found no proof in a Malaysian flood. |
| Offline shelter information | Potential | Not tested by us. |
| Kelantanese voice for help | Untested | No evidence found. |
| Dropping jobs, selling and potholes | Judgment | The survey should decide. |

**We must not say "first".** Say: "adapted to Kelantan kampung, and tested with one."

Project Agap showed no licence, so we learn from it and copy no code.

## 5. Ethics, safety and privacy

| Risk | Control |
|---|---|
| Looters find empty houses | No public list or map of households |
| Vulnerable people exposed | Minimum data, consent, no IC number, no medical details |
| False or prank SOS | Registered numbers or via the ketua kampung. Call back, never drop an unconfirmed request |
| Favouritism, including political | Order by need and time. Record who changed each status |
| Data used for campaigns or sales | One stated purpose, delete status after the season |
| Rumours | No public posting, no warnings from NADI |
| Someone left out | Households without a smartphone are added and checked by the ketua kampung |
| Over-reliance | 999 on every screen, printed backup list |

SMS sender numbers can be faked, and access can still be abused. These controls reduce risk without removing it.
PDPA obligations have not been checked. Check them before collecting real household data.

## 6. What we already have

Checked in the code at release 4.12.0.

| Existing part | Use |
|---|---|
| `shelters` table and Bencana view | Keep. Make it open without login and work offline |
| `help_requests`, `help_messages` | Possible base for "Perlu bantuan". Needs its access rules redesigned for this use |
| `sensors`, `sensor_readings` | Keep as a labelled prototype only |
| Service worker | Caches app shell and map tiles. Extend to shelter information |
| Household list, safe status, ketua kampung role, SMS fallback | Not found in the tables. To be built |
| Jobs, vendors, road reports, dialect features | Hide for the pilot, do not delete, if the team agrees |

Complete a security review before any real household data is stored.

## 7. Test before building

Show the flow on paper first. Wait until people are safe and free; Pasir Mas was flooding when this was written.

| Question | Ask | Stop or change if |
|---|---|---|
| How do you track households in a flood now? | Ketua kampung | WhatsApp or paper already works well |
| Would you tap a status during a flood? | Residents, including older ones | Most say no or cannot |
| Would you use this list? | APM or district officer | They would not use or trust it |
| What did you do after the last warning? | Residents | The problem is elsewhere, for example aid or evacuation routes |

The survey already asks about warning lead time, losses and reasons not to use NADI. Gaps to fix in a short follow-up:
- Did you get MySiren, and what did you do?
- Did you evacuate? If not, why?
- Did phone signal or power fail?
- Would you sign in during a flood?

**Check now:** the survey question "Apa yang anda buat masa itu?" on the flood page appears to have two blank options and is not required. I saw this in the form's data, not on the page itself.

Filter survey answers by district and by where the respondent came from. Share only totals, with no names, numbers or personal stories.

## 8. Roadmap

Each stage starts only when the one before it is done.

| Stage | Work | Done when |
|---|---|---|
| 0. Validate | Interviews, paper flow, survey review, settle the name | A ketua kampung agrees to try it |
| 1. Safe base | Security review, remove login wall for shelter information, offline shelter information | Works in airplane mode on a cheap phone |
| 2. Core | Household list, check-in, ketua kampung view, access rules | Access tests prove outsiders cannot read households |
| 3. Fallback | SMS message and printed list | A drill works with mobile data off |
| 4. Drill | One kampung, one announced exercise | Households reached and time taken are measured |
| 5. Pilot | Only with consent, a named owner and PDPA review | Agreed with the kampung and the relevant officer |

## 9. Team roles

| Role | Responsibility | Name |
|---|---|---|
| Field | Ketua kampung, residents, officers | |
| App | Check-in flow, offline, design | |
| Data and safety | Database, access rules, privacy | |
| Pitch and research | Evidence, survey, presentation | |

## 10. For the competition

1. Open with one real resident's story, with permission.
2. Airplane mode: shelter information still opens.
3. Mobile data off, signal on: the SMS fallback.
4. Drill results: households reached and time taken.
5. Say what NADI does not do.

Expected questions: *Why not MySiren?* It warns; we check who has not moved. *Why not WhatsApp?* We must answer this with interview evidence. *Is this new?* Similar tools exist abroad; ours is fitted to Kelantan and tested locally, once we have tested it.

## 11. Open questions

- Will a ketua kampung take part, and who is the backup?
- Who keeps the list after we graduate?
- Does the team keep the name? MCMC already runs "NADI" centres. The survey form disclaims a link; the app should too.
- Is there a usable open-shelter feed, and will JPS give written data permission?
- What does the competition actually score?

## Sources

1. https://www.malaymail.com/news/malaysia/2026/11/29/did-your-phone-sound-an-alarm-mysiren-completes-first-nationwide-emergency-test/245203
2. https://focusmalaysia.my/rm235m-mysiren-faces-questions-after-flash-floods-expose-local-authority-gap/
3. https://www.europeanproceedings.com/article/10.15405/epsbs.2020.10.02.45
4. https://www.thestar.com.my/news/nation/2025/01/21/hundreds-of-telco-towers-back-online-after-floods
5. https://www.tvsarawak.my/2025/11/26/nadma-mohon-mangsa-banjir-daftar-di-pps-lengkapkan-myibjkm-untuk-bantuan-rm1000/
6. https://github.com/Polqt/project-agap
7. https://www.nature.com/articles/s44304-026-00177-9
8. https://isvd.or.jp/en/columns/disaster-related-death-evacuation-plan-gap
