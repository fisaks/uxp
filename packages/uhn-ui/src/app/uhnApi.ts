import { createApi } from '@reduxjs/toolkit/query/react';
import { axiosBaseQuery } from './axiosBaseQuery';
import { getBaseUrl } from '@uxp/ui-lib';

export const uhnApi = createApi({
  reducerPath: 'uhnApi',
  baseQuery: axiosBaseQuery(),
  tagTypes: [
    'Blueprints',
    'BlueprintActivations',
    'ApiTokens',
    'Favorites',
    'LocationItemOrders',
    'LocationSectionOrder',
  ],
  endpoints: () => ({}), // Empty, features will inject endpoints
});
