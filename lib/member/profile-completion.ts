/** Mirrors uss.member_profile_missing: fullName, phone, emergencyContact, avatar, privacyConsent (030). */
const requiredFieldCount = 5;

export function profileCompletion(missingFields: string[]) {
  return {
    percentage: Math.round((1 - missingFields.length / requiredFieldCount) * 100),
    missingFields,
  };
}
