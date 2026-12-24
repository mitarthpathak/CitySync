'use strict';

// The world city grid: one Open-Meteo weather + one air-quality reading per city, fetched
// in ONE request each (Open-Meteo accepts comma-separated coordinates). Spread across every
// continent so no face of the globe is ever empty. Jaipur is deliberately absent: Amer
// (10 km away) already has its own dedicated weather/AQ feeds.
//
// Add or remove cities freely; ~40-60 keeps both requests comfortably small.
// icao: the airport whose weather report stands in when Open-Meteo doesn't answer.
module.exports = Object.freeze([
  // Asia
  { name: 'Achrol / Amity University', country: 'India', lat: 27.1764, lng: 75.9568, icao: 'VIJP' },
  { name: 'Delhi', country: 'India', lat: 28.6139, lng: 77.209, icao: 'VIDP' },
  { name: 'Mumbai', country: 'India', lat: 19.076, lng: 72.8777, icao: 'VABB' },
  { name: 'Kolkata', country: 'India', lat: 22.5726, lng: 88.3639, icao: 'VECC' },
  { name: 'Bengaluru', country: 'India', lat: 12.9716, lng: 77.5946, icao: 'VOBL' },
  { name: 'Karachi', country: 'Pakistan', lat: 24.8607, lng: 67.0011, icao: 'OPKC' },
  { name: 'Dhaka', country: 'Bangladesh', lat: 23.8103, lng: 90.4125, icao: 'VGHS' },
  { name: 'Beijing', country: 'China', lat: 39.9042, lng: 116.4074, icao: 'ZBAA' },
  { name: 'Shanghai', country: 'China', lat: 31.2304, lng: 121.4737, icao: 'ZSSS' },
  { name: 'Tokyo', country: 'Japan', lat: 35.6762, lng: 139.6503, icao: 'RJTT' },
  { name: 'Seoul', country: 'South Korea', lat: 37.5665, lng: 126.978, icao: 'RKSS' },
  { name: 'Bangkok', country: 'Thailand', lat: 13.7563, lng: 100.5018, icao: 'VTBD' },
  { name: 'Jakarta', country: 'Indonesia', lat: -6.2088, lng: 106.8456, icao: 'WIII' },
  { name: 'Manila', country: 'Philippines', lat: 14.5995, lng: 120.9842, icao: 'RPLL' },
  { name: 'Singapore', country: 'Singapore', lat: 1.3521, lng: 103.8198, icao: 'WSSS' },
  { name: 'Dubai', country: 'United Arab Emirates', lat: 25.2048, lng: 55.2708, icao: 'OMDB' },
  { name: 'Riyadh', country: 'Saudi Arabia', lat: 24.7136, lng: 46.6753, icao: 'OERK' },
  { name: 'Tehran', country: 'Iran', lat: 35.6892, lng: 51.389, icao: 'OIII' },
  { name: 'Istanbul', country: 'Turkey', lat: 41.0082, lng: 28.9784, icao: 'LTFM' },
  // Europe
  { name: 'London', country: 'United Kingdom', lat: 51.5074, lng: -0.1278, icao: 'EGLL' },
  { name: 'Paris', country: 'France', lat: 48.8566, lng: 2.3522, icao: 'LFPO' },
  { name: 'Berlin', country: 'Germany', lat: 52.52, lng: 13.405, icao: 'EDDB' },
  { name: 'Madrid', country: 'Spain', lat: 40.4168, lng: -3.7038, icao: 'LEMD' },
  { name: 'Rome', country: 'Italy', lat: 41.9028, lng: 12.4964, icao: 'LIRF' },
  { name: 'Moscow', country: 'Russia', lat: 55.7558, lng: 37.6173, icao: 'UUWW' },
  { name: 'Stockholm', country: 'Sweden', lat: 59.3293, lng: 18.0686, icao: 'ESSB' },
  // Africa
  { name: 'Cairo', country: 'Egypt', lat: 30.0444, lng: 31.2357, icao: 'HECA' },
  { name: 'Lagos', country: 'Nigeria', lat: 6.5244, lng: 3.3792, icao: 'DNMM' },
  { name: 'Nairobi', country: 'Kenya', lat: -1.2921, lng: 36.8219, icao: 'HKJK' },
  { name: 'Johannesburg', country: 'South Africa', lat: -26.2041, lng: 28.0473, icao: 'FAOR' },
  { name: 'Kinshasa', country: 'DR Congo', lat: -4.4419, lng: 15.2663, icao: 'FZAA' },
  { name: 'Casablanca', country: 'Morocco', lat: 33.5731, lng: -7.5898, icao: 'GMMN' },
  { name: 'Addis Ababa', country: 'Ethiopia', lat: 8.9806, lng: 38.7578, icao: 'HAAB' },
  // North America
  { name: 'New York', country: 'United States', lat: 40.7128, lng: -74.006, icao: 'KLGA' },
  { name: 'Los Angeles', country: 'United States', lat: 34.0522, lng: -118.2437, icao: 'KLAX' },
  { name: 'Chicago', country: 'United States', lat: 41.8781, lng: -87.6298, icao: 'KMDW' },
  { name: 'Houston', country: 'United States', lat: 29.7604, lng: -95.3698, icao: 'KHOU' },
  { name: 'Mexico City', country: 'Mexico', lat: 19.4326, lng: -99.1332, icao: 'MMMX' },
  { name: 'Toronto', country: 'Canada', lat: 43.6532, lng: -79.3832, icao: 'CYYZ' },
  { name: 'Vancouver', country: 'Canada', lat: 49.2827, lng: -123.1207, icao: 'CYVR' },
  // South America
  { name: 'São Paulo', country: 'Brazil', lat: -23.5505, lng: -46.6333, icao: 'SBSP' },
  { name: 'Rio de Janeiro', country: 'Brazil', lat: -22.9068, lng: -43.1729, icao: 'SBGL' },
  { name: 'Buenos Aires', country: 'Argentina', lat: -34.6037, lng: -58.3816, icao: 'SABE' },
  { name: 'Lima', country: 'Peru', lat: -12.0464, lng: -77.0428, icao: 'SPJC' },
  { name: 'Bogotá', country: 'Colombia', lat: 4.711, lng: -74.0721, icao: 'SKBO' },
  { name: 'Santiago', country: 'Chile', lat: -33.4489, lng: -70.6693, icao: 'SCEL' },
  // Oceania
  { name: 'Sydney', country: 'Australia', lat: -33.8688, lng: 151.2093, icao: 'YSSY' },
  { name: 'Perth', country: 'Australia', lat: -31.9505, lng: 115.8605, icao: 'YPPH' },
  { name: 'Auckland', country: 'New Zealand', lat: -36.8485, lng: 174.7633, icao: 'NZAA' },
]);
