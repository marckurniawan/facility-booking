## Design Notes

### Backend

#### Concurrency
- Booking overlap is enforced directly in the database using an `EXCLUDE USING GIST` constraint. The alternative is a check-then-insert approach in the application layer, but the simple implementation is vulnerable to race conditions under concurrent requests. It can be made safe using `SERIALIZABLE` transactions or locking, but this adds complexity and makes enforcement of the rule more dependent on application code. 
- Verified that PostgreSQL rejects overlapping booking records through the EXCLUDE constraint using direct database operations.
- Verified that two concurrent registration requests for the same email cannot both succeed when the database unique index is in place. One request succeeds, while the other receives an HTTP 409 response due to a unique-constraint violation. Temporarily dropping the index allowed both concurrent requests to succeed (HTTP 201), demonstrating that duplicate email prevention is enforced by the database unique index.

#### Password Hashing
- A bcrypt cost factor of 10 makes offline password guessing more computationally expensive for attackers who obtain a copy of the users table, while keeping hashing time manageable for users during registration and login. Each increase of one cost factor approximately doubles the hashing workload because bcrypt's iteration count grows as 2^cost. Higher values therefore also increase server CPU usage and authentication latency under load.
- Rejects passwords exceeding bcrypt's 72-byte input limit rather than truncating them. Truncation would cause different passwords sharing the same first 72 bytes to be treated as identical, even if their remaining bytes differ.
- Pre-hashing was considered as a way around the 72-byte limit but rejected. With an unkeyed fast hash such as SHA-256, an attacker holding leaked bcrypt hashes could test digests leaked from other sites against them (password shucking), then crack any match at the much higher speed of the fast hash. A keyed pre-hash (HMAC with a server-side secret) mitigates this but adds a secret to manage, which is not justified for passwords longer than 72 bytes.
- The minimum password length is 8 Unicode code points rather than 8 UTF-16 code units. No character composition rules are enforced, allowing users to choose passwords without mandatory symbols, numbers, or uppercase letters.

#### Input Validation
- Validates input types, formats, and constraints before invoking bcrypt to reject invalid requests early and avoid unnecessary CPU consumption from password hashing.
- Database constraints enforce integrity rules defined in the schema, including preventing overlapping bookings and duplicate usernames and emails. However, the schema does not validate email format or require an @ character, so this validation depends on application-level checks.
- Uses an allowlist to explicitly define which JSON request-body fields are accepted, preventing newly introduced fields, particularly sensitive fields such as role or permission attributes, from being unintentionally accepted.
- Passwords consisting entirely of whitespace are rejected as a business-level validation rule. However, leading, trailing, and internal whitespace in otherwise valid passwords are preserved without trimming, ensuring that the original password is hashed and verified consistently.

#### Data Normalization
- Email addresses are normalized to lowercase before being stored, while usernames preserve their original casing. Case-insensitive uniqueness is enforced through unique indexes on LOWER(email) and LOWER(username).

#### Error Handling
- Maps recognized PostgreSQL constraint violations to HTTP 409 Conflict using their SQLSTATE codes and constraint names rather than matching error message text, which may vary across PostgreSQL versions or configurations. Returns application-defined messages instead of exposing raw PostgreSQL error messages to clients.
- Implements a custom AppError class extending JavaScript's built-in Error class to represent expected application errors with explicitly defined HTTP status codes and client-safe messages. Uses instanceof AppError to distinguish application-defined errors from arbitrary errors rather than blindly trusting the status property of any error object.
- Handles malformed JSON request bodies with 400 Bad Request (entity.parse.failed) and oversized request bodies with 413 Payload Too Large (entity.too.large). The handler identifies these errors using err.type instead of matching error-message text because type is a structured error identifier and does not depend on the wording of the message. The response for oversized requests uses a generic message, Request body is too large, to avoid exposing the configured size limit or coupling the API response to an internal configuration value.
- Returns a generic HTTP 500 Internal Server Error response for unrecognized errors without exposing raw exception details to clients, preventing information leakage about the backend implementation, file paths, database tables, and SQL queries.

#### Known Limitations
- Duplicate email registration returns a specific HTTP 409 response indicating that the email address is already registered. This introduces an account enumeration risk because external users can determine whether an email address already has an existing account. This trade-off is currently accepted in favor of providing clearer registration feedback.
- No explicit rule restricts the characters allowed in usernames. Consequently, values containing spaces, such as a b c, are currently accepted.