/**
 * Centre points of Kelantan's districts (jajahan) and towns, for search and for moving the map.
 * They mark an area, never a building: do not use them for navigation.
 */
export const JAJAHAN_CENTER_COORDS: Record<string, { lat: number; lng: number }> = {
    'Bachok': { lat: 6.0625, lng: 102.3986 },
    'Gua Musang': { lat: 4.8821, lng: 101.9645 },
    'Jeli': { lat: 5.6980, lng: 101.8436 },
    'Kota Bharu': { lat: 6.1254, lng: 102.2381 },
    'Kuala Krai': { lat: 5.5347, lng: 102.1975 },
    'Machang': { lat: 5.7644, lng: 102.2136 },
    'Pasir Mas': { lat: 6.0425, lng: 102.1412 },
    'Pasir Puteh': { lat: 5.8333, lng: 102.4000 },
    'Tanah Merah': { lat: 5.8083, lng: 102.1481 },
    'Tumpat': { lat: 6.1978, lng: 102.1672 },
};

export const SUBDISTRICT_COORDS: Record<string, { lat: number; lng: number }> = {
    // Kota Bharu
    'PENGKALAN CHEPA': { lat: 6.1735, lng: 102.2905 },
    'KUBANG KERIAN': { lat: 6.0882, lng: 102.2741 },
    'PANJI': { lat: 6.1345, lng: 102.2852 },
    'KADOK': { lat: 5.9921, lng: 102.2541 },
    'KETEREH': { lat: 5.9582, lng: 102.2485 },
    'MELOR': { lat: 5.9645, lng: 102.3012 },
    'KOK LANAS': { lat: 5.9125, lng: 102.2385 },
    'PERINGAT': { lat: 6.0351, lng: 102.2952 },
    'BADANG': { lat: 6.1852, lng: 102.2741 },
    'SERING': { lat: 6.1425, lng: 102.3152 },
    'SALOR': { lat: 6.0425, lng: 102.2052 },
    'BANGGU': { lat: 6.0742, lng: 102.3251 },
    'PENDEK': { lat: 6.0582, lng: 102.2215 },
    'LUNDANG': { lat: 6.1082, lng: 102.2512 },
    'BETA HULU': { lat: 5.9921, lng: 102.1851 },
    'BETA HILIR': { lat: 6.0125, lng: 102.2052 },

    // Pasir Mas
    'RANTAU PANJANG': { lat: 6.0212, lng: 101.9741 },
    'CHETOK': { lat: 5.9851, lng: 102.1152 },
    'BUNUT SUSU': { lat: 6.0682, lng: 102.1851 },
    'GUAL PERIOK': { lat: 6.0021, lng: 102.0452 },
    'MERANTI': { lat: 6.0742, lng: 102.1124 },
    'LUBOK SETOL': { lat: 5.9325, lng: 101.9852 },
    'LATI': { lat: 6.0385, lng: 102.1285 },

    // Gua Musang
    'CHIKU': { lat: 5.0125, lng: 102.1152 },
    'BERTAM': { lat: 4.9351, lng: 101.9851 },
    'KUALA BETIS': { lat: 4.9125, lng: 101.7851 },
    'PALOH': { lat: 5.0851, lng: 102.1452 },
    'RENOK': { lat: 4.8451, lng: 101.9421 },
    'STAR': { lat: 4.9521, lng: 101.9685 },
    'LIMAU KASTURI': { lat: 4.9785, lng: 101.9852 },

    // Kuala Krai
    'MANEK URAI': { lat: 5.3851, lng: 102.2281 },
    'DABONG': { lat: 5.3795, lng: 102.0114 },
    'LALOH': { lat: 5.3285, lng: 102.2685 },
    'PAHI': { lat: 5.4851, lng: 102.2152 },
    'BATU JONG': { lat: 5.4421, lng: 102.2012 },
    'STONG': { lat: 5.3485, lng: 101.9685 },
    'KEMUBU': { lat: 5.2785, lng: 102.0185 },

    // Tanah Merah
    'BUKIT BUNGA': { lat: 5.8325, lng: 101.8951 },
    'AIR LANAS': { lat: 5.7851, lng: 101.8852 },
    'GUAL JEDOK': { lat: 5.8251, lng: 102.0851 },
    'BATANG MERBAU': { lat: 5.7485, lng: 102.0521 },
    'KUSIAL': { lat: 5.7785, lng: 102.1285 },
    'TEBING TINGGI': { lat: 5.8160, lng: 102.1294 },

    // Tumpat
    'PENGKALAN KUBOR': { lat: 6.2185, lng: 102.1452 },
    'WAKAF BHARU': { lat: 6.1185, lng: 102.2052 },
    'CHABANG EMPAT': { lat: 6.1685, lng: 102.1852 },
    'KG LAUT': { lat: 6.1551, lng: 102.2252 },
    'PALEKBANG': { lat: 6.1385, lng: 102.2185 },
    'GETING': { lat: 6.2105, lng: 102.1185 },

    // Bachok
    'JELAWAT': { lat: 6.0125, lng: 102.3785 },
    'TANGOK': { lat: 6.0685, lng: 102.4052 },
    'BERIS PANCHOR': { lat: 6.1100, lng: 102.3505 },
    'MELAWI': { lat: 6.0021, lng: 102.4285 },
    'PAK BADOL': { lat: 6.0285, lng: 102.3652 },

    // Machang
    'PULAI CHONDONG': { lat: 5.8785, lng: 102.2252 },
    'TEMANGAN': { lat: 5.7051, lng: 102.1521 },
    'LABOK': { lat: 5.8251, lng: 102.2152 },
    'TOK BOK': { lat: 5.8121, lng: 102.2252 },

    // Pasir Puteh
    'CHERANG RUKU': { lat: 5.8785, lng: 102.5052 },
    'GAAL': { lat: 5.8125, lng: 102.3521 },
    'BUKIT ABAL': { lat: 5.8369, lng: 102.4015 },
    'TUALANG TINGGI': { lat: 5.8521, lng: 102.4285 },

    // Jeli
    'BATU MELINTANG': { lat: 5.6325, lng: 101.7351 },
    'KUALA BALAH': { lat: 5.4285, lng: 101.9152 },
    'LUBOK BONGOR': { lat: 5.5125, lng: 101.8852 },
};
