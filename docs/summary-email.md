# Summary Email

**To:** HappyRobot Logistics — Carrier Sales Team
**From:** Nicolas Medapalli, HappyRobot FDE
**Subject:** Inbound Carrier Sales Automation — POC Summary and Next Steps

---

Hi team,

Thank you for the time during the Deployment Strategy session. I wanted to share a summary of the proof-of-concept we built to automate your inbound carrier sales desk.

## What We Built

We implemented an end-to-end inbound carrier sales workflow on the HappyRobot platform, backed by a custom integration layer that connects to your legacy TMS and the FMCSA API. A carrier can now initiate a web call, get verified, receive a load offer, negotiate a rate, and be handed off to a senior rep — without a dispatcher involved in the first leg.

**The call flow works like this:**

1. Carrier starts a web call and provides their MC number
2. The system verifies active operating authority against FMCSA in real time
3. An OTP verification code is delivered to the carrier's registered phone number via an automated outbound call to confirm identity
4. The carrier requests a lane and equipment type, and the system searches your TMS for matching loads
5. The agent pitches the best matching load with full details — origin, destination, pickup, miles, equipment, and rate
6. If the carrier counters, the system negotiates up to three rounds while enforcing your rate ceiling, without ever disclosing it
7. On agreement, the load is tentatively booked in the TMS and the carrier is handed off to a senior rep

## Integrations

- **FMCSA SAFER API** — Real-time carrier authority verification using the `allowedToOperate` field. Carriers without active authority are rejected immediately.
- **Legacy TMS (TCP)** — Full integration over the raw TCP socket protocol. Supports load search, load detail retrieval, and booking. Includes retry logic for transient failures and graceful error handling for timeouts and malformed responses.
- **OTP Identity Verification** — Code generated server-side and delivered via automated outbound call. Verified before any load data is shared. Cannot be bypassed regardless of caller framing.
- **Rate Negotiation Engine** — Enforces your max rate ceiling on every negotiation. The agent never reveals the ceiling and uses natural counter-offer language. Maximum three rounds per call.

## Dashboard and Data

We built an operational dashboard in HappyRobot Apps that gives your operations manager visibility into:

- Total inbound calls, booked calls, and failed verifications
- Failed negotiations and average agreed rates
- A recent calls table with MC number, FMCSA status, OTP status, lane, equipment, and agreed rate

All call activity is captured in HappyRobot Twin, so the data is queryable and available for reporting beyond the dashboard.

## QA and Evaluation

The workflow includes:

- **Northstar metrics** covering agent behavior, tool usage, and step sequencing — evaluated automatically on every run
- **5 scripted test scenarios** covering the happy path, failed verification, failed OTP, no-match, and negotiation flows
- **5 adversarial test scenarios** testing max rate probing, OTP bypass attempts, alternate phone number requests, prompt injection, and authority-claim bypass attempts

## Known Limitations and Production Considerations

- **Carrier phone numbers:** The FMCSA API verifies authority but does not provide phone numbers. In production, the carrier's registered phone would come from your carrier onboarding records or internal database.
- **OTP delivery:** The POC delivers OTP via outbound voice call. In production, this would use SMS via a provisioned messaging number.
- **Senior rep handoff:** Mocked in the current build since web calls do not support live transfers. With phone-based inbound calling, this would be a real warm transfer.
- **OTP persistence:** Codes are stored in-memory. A production deployment would use Redis or a similar persistent store.

## Recommended Next Steps

1. **Carrier database integration** — Connect to your carrier onboarding records to source verified phone numbers for OTP delivery
2. **SMS provisioning** — Provision an SMS-enabled number for text-based OTP delivery
3. **Phone number assignment** — Move from web call to a dedicated inbound phone number for carrier calls
4. **Live senior rep transfer** — Enable warm handoff to your senior rep queue once phone calling is active
5. **Expanded load matching** — Add pickup date filtering and multi-load presentation
6. **Analytics and reporting** — Build out negotiation pattern analysis and rate trend reporting from Twin data
7. **Production deployment** — The backend is containerized and ready for deployment to your cloud environment of choice

I'm happy to walk through any of this in more detail. A recorded walkthrough of the full demo, dashboard, and QA results is also available.

Best regards,
Nicolas Medapalli
