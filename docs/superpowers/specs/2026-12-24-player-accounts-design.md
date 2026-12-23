# Player accounts and registering for a night: design

Approved by Omar on 2026-12-24: he answered the one open question on the proposal ("Confirm them each night for now"). Lines marked *(my call)* weren't in the proposal.

## Why

Omar: "I want to allow other user to sign up in the app and register to a tournament. Also to have an male female options. Plays right, left or both sides."

Today only organizers can sign in, and only they fill a night's list, from names collected on WhatsApp. Players should put themselves forward, and organizers should know who plays which side when they make teams.

## Goals

- A player signs in with Google, says who they are, male or female, and right, left or both.
- An organizer approves each account **once**, so nobody takes someone else's name and ranking, and one person never becomes two players.
- A player asks to join a night whose registration is open. An organizer **confirms each person, each night**.
- Organizers see sides while making teams, and Make balanced teams pairs a right with a left where it can.

## Non-goals

SMS or WhatsApp codes (they cost money), joining as a pair, payments, notifications (not possible on the free plan), players renaming themselves, seasons, strikes. Making teams by male/female: the choice is shown and counted, not used, until Omar says how.

## Anti-goals

- Nobody becomes an organizer by signing up: that stays invite-only.
- Following a night with its link must never need an account.
- Nothing here may slow down or change scoring on a match night.

## How it works

- **Signing up.** After Google sign-in: find your name on the player list, or say you're new; Male or Female; Right, Left or Both. A name that already has an account can't be picked. It can be changed until an organizer decides. The form says what organizers see (Google name and email) and that only they see male/female.
- **Approving.** The Players page starts with the accounts waiting (and a night's Teams tab with those who came from its link): Google name, email, who they say they are (with their matches and rating, so a wrong claim stands out). **Approve**, **It's someone else** (link them to another player: a new "Ahmed Awaad" who is really Ahmed Awad), or **Don't approve**. Any club's organizer can, because the player list is shared. An organizer can disconnect an account later; the player and their ranking stay.
- **Someone who signed up from a night's link** *(my call)* has, in effect, asked for that night too. The organizer gets **Approve and add to {night}** next to **Approve only**, which leaves them in that night's queue with the time they first asked. Without this everyone's first night would need two separate waits.
- **Registration** is off until an organizer opens it on the night's Teams tab, and can be closed again.
- **Joining.** Everyone with the link sees that registration is open and how many places are left. **Join** sends a request; the organizer sees requests in the order they came, with each side, and taps **Confirm** (onto the night's list, not paid) or **Decline**. When the list is full, the requests are the **waiting list**: the player reads that, and the organizer confirms the next one when a place frees up. Nobody moves up by themselves, because Omar confirms each person.
- **Leaving.** A request can be taken back. Someone confirmed can leave by themselves until they're on a team or marked paid; after that the app tells them to talk to an organizer. Organizers see who left.
- **Who sees what.** Side: everyone. Male/female: organizers and the player. Requests: organizers of that club and the player who asked *(my call: being declined isn't public)*. The night's list and Paid stay public, as now.
- **Organizers** can set anyone's side and male/female on the Players page, for people who never sign up, and can have a player profile themselves.
- **Finding requests** *(my call)*: with no notifications, an organizer's Home says "3 new accounts to approve" and "4 asked to join Padel Night", with links.
- **Your matches:** a linked player is picked automatically on their phone.
- **Making teams:** two rights or two lefts together count as a cost, smaller than repeating last week's partner; "both" and "not set" go with anyone.

## Approaches

1. **An account record beside the player, linked by an organizer (picked).** The 73 players keep their IDs, history and ratings; `players.uid`, planned from the start, gets filled in.
2. **Accounts create their own players.** Less to approve, but it splits rankings and lets strangers onto the shared list.
3. **Joining puts you straight on the list.** Less work each week. Omar chose confirming "for now": requests are separate records, so switching later is one rule and one button.

## Data

```
accounts/{uid}                          the person and organizers: displayName, email, status waiting|approved|refused, playerId | null, name | null (new),
                                        gender m|f, side right|left|both, tid | null (the night they came from), askedAt, decidedBy, decidedAt
players/{pid}                           + uid (the linked account), side
playerPrivate/{pid}                     gender; organizers and the player only (Firestore rules are per document)
tournaments/{tid}                       + registration "open" | missing
tournaments/{tid}/applications/{pid}    uid, clubId, tid, status applied|declined|left, askedAt. Deleted when confirmed: being on the list (entries) is the confirmation
```

The rules enforce it: one account per player and one player per account, only the linked person asks (while registration is open, at the server's time) or leaves (while not paid), and a player can never change anything but their own side, male/female and requests. One thing the rules can't check is whether the person leaving is on a team (it would take a look-up per team, over the limit): the app doesn't offer it, and if two phones cross, organizers see "left, and is still on A1" with a button that takes them off.

An app that hasn't updated keeps working: it can't delete a player who has an account, and shows no requests.

## Left to the builder

Layout, exact copy, and the size of the same-side cost.
