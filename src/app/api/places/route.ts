/**
 * Names the area around a position: GET /api/places?lat=..&lng=..
 * Village or town level only, because the answer is shown in public (Aduan).
 * `location` is null when no name is known; it is never made up from the coordinates.
 */
import { NextResponse } from 'next/server';
import { clientIp, limit, position, route } from '@/src/lib/server/api';

// Centroid coordinates for Malaysian districts and cities (used for offline reverse geocoding fallback)
const MALAYSIA_LOCATIONS: { name: string; state: string; lat: number; lng: number }[] = [
    // Terengganu
    { name: 'Kuala Terengganu', state: 'Terengganu', lat: 5.3302, lng: 103.1408 },
    { name: 'Kuala Nerus', state: 'Terengganu', lat: 5.3856, lng: 103.0789 },
    { name: 'Marang', state: 'Terengganu', lat: 5.2056, lng: 103.2059 },
    { name: 'Dungun', state: 'Terengganu', lat: 4.7753, lng: 103.4162 },
    { name: 'Kemaman / Chukai', state: 'Terengganu', lat: 4.2333, lng: 103.4167 },
    { name: 'Hulu Terengganu / Kuala Berang', state: 'Terengganu', lat: 5.0667, lng: 103.0167 },
    { name: 'Setiu', state: 'Terengganu', lat: 5.5667, lng: 102.7333 },
    { name: 'Besut / Jerteh', state: 'Terengganu', lat: 5.7500, lng: 102.5500 },

    // Kelantan
    { name: 'Kota Bharu', state: 'Kelantan', lat: 6.1254, lng: 102.2381 },
    { name: 'Pasir Mas', state: 'Kelantan', lat: 6.0433, lng: 102.1400 },
    { name: 'Tumpat', state: 'Kelantan', lat: 6.1983, lng: 102.1678 },
    { name: 'Bachok', state: 'Kelantan', lat: 6.0667, lng: 102.4000 },
    { name: 'Pasir Puteh', state: 'Kelantan', lat: 5.8333, lng: 102.4000 },
    { name: 'Machang', state: 'Kelantan', lat: 5.7667, lng: 102.2167 },
    { name: 'Tanah Merah', state: 'Kelantan', lat: 5.8083, lng: 102.1472 },
    { name: 'Kuala Krai', state: 'Kelantan', lat: 5.5319, lng: 102.2008 },
    { name: 'Jeli', state: 'Kelantan', lat: 5.6983, lng: 101.8425 },
    { name: 'Gua Musang', state: 'Kelantan', lat: 4.8822, lng: 101.9686 },

    // Pahang
    { name: 'Kuantan', state: 'Pahang', lat: 3.8077, lng: 103.3260 },
    { name: 'Temerloh', state: 'Pahang', lat: 3.4489, lng: 102.4172 },
    { name: 'Bentong', state: 'Pahang', lat: 3.5222, lng: 101.9083 },
    { name: 'Pekan', state: 'Pahang', lat: 3.4836, lng: 103.3996 },
    { name: 'Rompin', state: 'Pahang', lat: 2.8167, lng: 103.4833 },
    { name: 'Maran', state: 'Pahang', lat: 3.5833, lng: 102.7667 },
    { name: 'Jerantut', state: 'Pahang', lat: 3.9333, lng: 102.3667 },
    { name: 'Lipis', state: 'Pahang', lat: 4.1842, lng: 102.0467 },
    { name: 'Raub', state: 'Pahang', lat: 3.7897, lng: 101.8572 },
    { name: 'Cameron Highlands', state: 'Pahang', lat: 4.4714, lng: 101.3764 },

    // Klang Valley / Selangor / KL / Putrajaya
    { name: 'Kuala Lumpur', state: 'W.P. Kuala Lumpur', lat: 3.1390, lng: 101.6869 },
    { name: 'Putrajaya', state: 'W.P. Putrajaya', lat: 2.9264, lng: 101.6964 },
    { name: 'Petaling Jaya', state: 'Selangor', lat: 3.1073, lng: 101.6067 },
    { name: 'Shah Alam', state: 'Selangor', lat: 3.0738, lng: 101.5183 },
    { name: 'Subang Jaya', state: 'Selangor', lat: 3.0567, lng: 101.5851 },
    { name: 'Klang', state: 'Selangor', lat: 3.0449, lng: 101.4456 },
    { name: 'Kajang / Bangi', state: 'Selangor', lat: 2.9927, lng: 101.7909 },
    { name: 'Cyberjaya / Sepang', state: 'Selangor', lat: 2.9213, lng: 101.6559 },
    { name: 'Gombak / Selayang', state: 'Selangor', lat: 3.2379, lng: 101.6543 },
    { name: 'Rawang', state: 'Selangor', lat: 3.3214, lng: 101.5768 },

    // Perak
    { name: 'Ipoh', state: 'Perak', lat: 4.5975, lng: 101.0901 },
    { name: 'Taiping', state: 'Perak', lat: 4.8500, lng: 100.7333 },
    { name: 'Teluk Intan', state: 'Perak', lat: 4.0259, lng: 101.0213 },
    { name: 'Manjung / Seri Manjung', state: 'Perak', lat: 4.1978, lng: 100.6653 },

    // Penang & Kedah & Perlis
    { name: 'George Town', state: 'Pulau Pinang', lat: 5.4141, lng: 100.3288 },
    { name: 'Butterworth / Seberang Perai', state: 'Pulau Pinang', lat: 5.3991, lng: 100.3638 },
    { name: 'Alor Setar', state: 'Kedah', lat: 6.1248, lng: 100.3678 },
    { name: 'Sungai Petani', state: 'Kedah', lat: 5.6470, lng: 100.4877 },
    { name: 'Kulim', state: 'Kedah', lat: 5.3649, lng: 100.5618 },
    { name: 'Langkawi', state: 'Kedah', lat: 6.3500, lng: 99.8000 },
    { name: 'Kangar', state: 'Perlis', lat: 6.4414, lng: 100.1986 },

    // Negeri Sembilan & Melaka & Johor
    { name: 'Seremban', state: 'Negeri Sembilan', lat: 2.7258, lng: 101.9424 },
    { name: 'Port Dickson', state: 'Negeri Sembilan', lat: 2.5228, lng: 101.7961 },
    { name: 'Bandaraya Melaka', state: 'Melaka', lat: 2.1896, lng: 102.2501 },
    { name: 'Johor Bahru', state: 'Johor', lat: 1.4927, lng: 103.7414 },
    { name: 'Batu Pahat', state: 'Johor', lat: 1.8548, lng: 102.9325 },
    { name: 'Muar', state: 'Johor', lat: 2.0442, lng: 102.5689 },
    { name: 'Kluang', state: 'Johor', lat: 2.0305, lng: 103.3187 },

    // Sabah & Sarawak
    { name: 'Kuching', state: 'Sarawak', lat: 1.5533, lng: 110.3592 },
    { name: 'Miri', state: 'Sarawak', lat: 4.3995, lng: 113.9914 },
    { name: 'Sibu', state: 'Sarawak', lat: 2.3000, lng: 111.8167 },
    { name: 'Kota Kinabalu', state: 'Sabah', lat: 5.9804, lng: 116.0735 },
    { name: 'Sandakan', state: 'Sabah', lat: 5.8388, lng: 118.1173 },
    { name: 'Tawau', state: 'Sabah', lat: 4.2447, lng: 117.8912 },
    { name: 'Labuan', state: 'W.P. Labuan', lat: 5.2831, lng: 115.2308 }
];

// The nearest town within about 40 km, or null
function nearestTown(lat: number, lng: number) {
    let best = null, bestDistance = 0.15; // degrees squared
    for (const town of MALAYSIA_LOCATIONS) {
        const distance = (town.lat - lat) ** 2 + (town.lng - lng) ** 2;
        if (distance < bestDistance) [best, bestDistance] = [town, distance];
    }
    return best;
}

async function askNominatim(lat: number, lng: number): Promise<{ location: string; state: string | null } | null> {
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&zoom=16&addressdetails=1`, {
            headers: { 'User-Agent': 'NADI-Civic-App/1.0' }, // Nominatim refuses requests without a name
            signal: AbortSignal.timeout(3000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const addr: Record<string, string | undefined> = (await res.json()).address ?? {};
        const area = addr.suburb || addr.quarter || addr.neighbourhood || addr.village || addr.residential || '';
        const town = addr.city || addr.town || addr.municipality || addr.district || addr.state_district || addr.county || '';
        const isSame = area.toLowerCase().includes(town.toLowerCase()) || town.toLowerCase().includes(area.toLowerCase());
        const location = area && town && !isSame ? `${area}, ${town}` : area || town;
        return location ? { location, state: addr.state ?? null } : null;
    } catch (e) {
        console.warn('[places] Nominatim did not answer:', e instanceof Error ? e.message : e);
        return null;
    }
}

export const GET = route(async request => {
    const { lat, lng } = position(request);
    limit('places', clientIp(request), 30);
    const found = await askNominatim(lat, lng);
    const town = found ? null : nearestTown(lat, lng);
    return NextResponse.json({
        success: true,
        location: found?.location ?? town?.name ?? null,
        state: found?.state ?? town?.state ?? null,
    }, { headers: { 'Cache-Control': found ? 'public, s-maxage=86400' : 'no-store' } });
});
