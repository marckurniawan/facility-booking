## Design Notes

### Backend

#### Concurrency
- Booking overlap is enforced directly in the database using an `EXCLUDE USING GIST` constraint. The alternative is a check-then-insert approach in the application layer, but the simple implementation is vulnerable to race conditions under concurrent requests. It can be made safe using `SERIALIZABLE` transactions or locking, but this adds complexity and makes enforcement of the rule more dependent on application code. 
- Verified that PostgreSQL rejects overlapping booking records through the EXCLUDE constraint using direct database operations.

#### Password Hashing
- A bcrypt cost factor of 10 makes offline password guessing more computationally expensive for attackers who obtain a copy of the users table, while keeping hashing time manageable for users during registration and login. Each increase of one round approximately doubles the hashing workload, so higher values also increase server CPU usage and authentication latency under load. 
- Rejects passwords exceeding bcrypt's 72-byte input limit rather than truncating them. Truncation would cause different passwords sharing the same first 72 bytes to be treated as identical, even if their remaining bytes differ.
- Avoids pre-hashing to keep the password-hashing implementation simpler and avoid additional complexity and potential encoding pitfalls when handling or converting binary hash output.
- The minimum password length is measured in Unicode code points rather than UTF-16 code units to handle Unicode characters consistently. No character composition rules are enforced, allowing users to choose passwords without mandatory symbols, numbers, or uppercase letters.

#### Input Validation
- Validates input types, formats, and constraints before invoking bcrypt to reject invalid requests early and avoid unnecessary CPU consumption from password hashing.
- Database constraints provide a final layer of data integrity protection, even when application-level validation is bypassed.
- Uses an allowlist to explicitly define which JSON request-body fields are accepted, rather than relying on a denylist.
- Verified that duplicate email registration is prevented by the database unique index. Temporarily dropping the index allowed two registration requests for the same email to succeed (HTTP 201), demonstrating that uniqueness is enforced by the database rather than relying solely on application-level validation.
- Passwords consisting entirely of whitespace are rejected as a business-level validation rule. However, leading, trailing, and internal whitespace in otherwise valid passwords are preserved without trimming, ensuring that the original password is hashed and verified consistently.

#### Error Handling
- Maps recognized PostgreSQL constraint violations to HTTP 409 Conflict using their SQLSTATE codes and constraint names rather than matching error message text, which may vary across PostgreSQL versions or configurations. Returns application-defined messages instead of exposing raw PostgreSQL error messages to clients.
- Implements a custom AppError class extending JavaScript's built-in Error class to represent expected application errors with explicitly defined HTTP status codes and client-safe messages. Uses instanceof AppError to distinguish application-defined errors from arbitrary errors rather than blindly trusting the status property of any error object.
- Handles malformed JSON requests by checking for the parser error type entity.parse.failed and returning HTTP 400 Bad Request.
- Returns a generic HTTP 500 Internal Server Error response for unrecognized errors. Detailed error information is kept in server-side logs rather than exposed to clients, preventing information leakage about the backend implementation, file paths, database tables, and SQL queries.

#### Known Limitations
- Duplicate email registration returns a specific HTTP 409 response indicating that the email address is already registered. This introduces an account enumeration risk because external users can determine whether an email address already has an existing account. This trade-off is currently accepted in favor of providing clearer registration feedback.