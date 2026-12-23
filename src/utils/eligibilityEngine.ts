/**
 * Compares what a person typed (age, income, status, dependents) with the rules of each aid program.
 *
 * The rules are written next to each program in src/data/aidPrograms.ts, never guessed from its text.
 * Most programs also have conditions this form cannot check; those give "maybe", never a plain yes.
 */
export interface Profile { age: number; income: number; status: string; dependents: number }

export interface AidRules {
    minAge?: number;
    maxAge?: number;
    /** RM a month. */
    minIncome?: number;
    maxIncome?: number;
    needs?: 'oku' | 'children';
    /** A condition the form cannot check. */
    alsoNeeds?: string;
}

export interface AidProgram {
    id: string;
    name: string;
    provider: string;
    type: 'government' | 'ngo' | 'community' | 'zakat';
    description: string;
    eligibility: string;
    status: 'active' | 'upcoming' | 'closed';
    deadline?: string;
    location: string;
    url?: string;
    /** A function when the limits depend on the person, as with STR. */
    rules?: AidRules | ((person: Profile) => AidRules);
}

export interface EligibilityResult { isEligible: boolean | 'maybe'; reason: string }

const rm = (value: number) => `RM${value.toLocaleString('en-MY')}`;

export function checkEligibility(person: Profile, program: AidProgram): EligibilityResult {
    const rules = typeof program.rules === 'function' ? program.rules(person) : program.rules ?? {};
    const failed = [
        rules.minAge !== undefined && person.age < rules.minAge && `umur mesti ${rules.minAge} tahun ke atas`,
        rules.maxAge !== undefined && person.age > rules.maxAge && `umur mesti ${rules.maxAge} tahun ke bawah`,
        rules.minIncome !== undefined && person.income < rules.minIncome && `pendapatan mesti sekurang-kurangnya ${rm(rules.minIncome)} sebulan`,
        rules.maxIncome !== undefined && person.income > rules.maxIncome && `pendapatan mesti ${rm(rules.maxIncome)} sebulan ke bawah`,
        rules.needs === 'oku' && person.status !== 'OKU' && 'untuk pemegang Kad OKU',
        rules.needs === 'children' && person.dependents < 1 && 'untuk keluarga yang ada anak',
    ].filter(Boolean);
    if (failed.length) return { isEligible: false, reason: `Tidak memenuhi syarat: ${failed.join('; ')}.` };
    if (rules.alsoNeeds) return { isEligible: 'maybe', reason: `Syarat lain yang perlu anda semak: ${rules.alsoNeeds}.` };
    return { isEligible: true, reason: 'Maklumat anda memenuhi syarat umur dan pendapatan program ini.' };
}
