import React from 'react';
import { TrustedLiveArenaView } from './TrustedLiveArenaView';

// Competition attempts are always started, timed, and scored by the trusted API.
export const LiveArenaView: React.FC = () => <TrustedLiveArenaView />;
