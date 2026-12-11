import type { BaseQueryFn } from '@reduxjs/toolkit/query';
import { ApiErrorResponse, AxiosUtil } from '@uxp/common';
import { createRefreshingAxios } from '@uxp/ui-lib';
import { AxiosRequestConfig } from 'axios';

// No fixed baseURL: it is set in each request.
const axiosInstance = createRefreshingAxios();

export const axiosBaseQuery = (): BaseQueryFn<
    {
        url: string;
        method?: AxiosRequestConfig['method'];
        data?: AxiosRequestConfig['data'];
        params?: AxiosRequestConfig['params'];
        headers?: AxiosRequestConfig['headers']
    },
    unknown,
    ApiErrorResponse
> =>
    async ({ url, method = 'GET', data, params, headers }) => {
        try {
            const result = await axiosInstance({
                url: url,
                method,
                data,
                params,
                headers
            });

            return { data: result.data };
        } catch (axiosError) {
            return {
                error: AxiosUtil.getErrorResponse(axiosError)
            };
        }
    };
