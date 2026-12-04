# Cosmetic backlog

Found while checking phone controls on 0.3.103. Not fixed in 0.3.104. None of these block a bid or a play.

| Game | State | Size | Issue | Severity |
| --- | --- | --- | --- | --- |
| Hearts | Passing, cards selected | 375x560, 375x667, 390x664, 430x740 | The "Hand" / "1" label (`.pass-ui__round-label`) sits over the felt and the stats strip. Same on 0.3.102. | looks broken |
| Spades, Euchre | Bid and trick states | 375x560 | A toast such as "Heather bids 5" overlaps the top of the bid sheet for about 2 seconds. | cosmetic |
| Euchre | Trick play | 375x560 | The trick circle is cramped against the side seats. Controls are not clipped. | cosmetic |
| Euchre | Trick play, human to follow | 375x560 | The YOU bar covers about 39 px of the bottom of the played cards. The bid-sheet height fix does not apply once the hand is in play. | looks broken |
| All | Hand fans | Phone widths | The lower corners of a fanned hand run past the bottom edge so the rank stays visible. A hit on a card center can land on the neighbor because the fan overlaps. | cosmetic |
