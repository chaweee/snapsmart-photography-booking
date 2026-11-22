# Gallery consent and privacy test cases

Use researcher-owned dummy accounts and photos. Never include real client photos or signed URLs in the test evidence. The public portfolio is publicly accessible; only publish a dummy image you are authorized to use and remove it after the test if desired.

| No. | Test | Steps | Expected result | Status so far |
| --- | --- | --- | --- | --- |
| CT-01 | Public consent not granted | As Client A, leave the public-photo consent checkbox unchecked when booking. Check the booking's gallery permission as admin. | Permission is shown as Private / public permission not granted. | User reported passed. |
| CT-02 | Private gallery does not automatically publish | Release Client A's dummy gallery, then open the public portfolio while logged out. | Releasing a private gallery does not automatically add its photos to the public portfolio. | User reported passed. |
| CT-03 | Admin checks consent | As admin, open Client A's gallery and check its public-photo consent. Do not manually upload photos without verified permission. | Consent status and warning are visible. The admin follows the manual publishing procedure. | Updated UI needs testing; manual upload does not automatically enforce consent. |
| CT-04 | Logged-out gallery page | While logged out, open `/client/galleries`. | Redirect to login and no private photos displayed. | User reported passed. |
| CT-05 | Another client | Sign in as Client B and open `/client/galleries`. | Client A's gallery is not displayed. | User reported passed for the UI. |
| CT-06 | Copied app image address | Copy the dummy photo's displayed `blob:` image address from Client A's gallery; try it in a separate incognito session, then as Client B. | The browser-local image address does not display the photo in the separate session. | User reported passed locally. Repeat on the deployed version used for the demo. |
| CT-07 | Staff opens client gallery | As photographer, open `/client/galleries` directly. | Access denied; no client gallery displayed. | User reported passed. |
| CT-08 | Permission granted and manual publication | Create a dummy booking with public-photo consent checked; verify its status as admin. Manually upload an approved dummy photo through the separate public portfolio tool, then view the portfolio logged out. | The booking shows public permission and the manually uploaded photo appears publicly. | Not yet tested. |

CT-03 is an admin workflow reminder, not a guarantee that the separate portfolio uploader automatically checks or enforces consent. CT-06 covers only the image address presented by the updated UI, not all possible direct-access methods. Authorized users can save or share photo contents, and previously issued Storage signed URLs can remain usable until expiration. Private-gallery authorization and public-marketing consent are different checks.
