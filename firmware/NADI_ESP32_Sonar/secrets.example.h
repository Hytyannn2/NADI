// Copy to secrets.h (gitignored) and fill in real values.
#ifndef SECRETS_H
#define SECRETS_H

// Shared secret that signs every LoRa packet. Must be identical in
// firmware/NADI_LoRa_Receiver/secrets.h. Use 32+ random characters.
const char *const LORA_HMAC_KEY = "change-me-to-a-long-random-string";

#endif
