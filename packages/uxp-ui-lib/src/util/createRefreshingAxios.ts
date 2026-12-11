import axios, { AxiosInstance, InternalAxiosRequestConfig } from "axios";

type QueuedRequest = { resolve: () => void; reject: (error: unknown) => void };
type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean };

/**
 * Axios that asks UXP for a new access token when a request is answered with 401, and then sends the request again. Requests that
 * arrive while the token is being renewed wait for it, so only one renewal is made at a time.
 *
 * @param baseURL Prefix of every request. Leave it out when each request gives its full url.
 */
export const createRefreshingAxios = ({ baseURL = "" }: { baseURL?: string } = {}): AxiosInstance => {
    const instance = axios.create({ baseURL, withCredentials: true });

    let isRefreshing = false;
    let failedQueue: QueuedRequest[] = [];

    const processQueue = (error: unknown, success: boolean) => {
        failedQueue.forEach((queued) => (success ? queued.resolve() : queued.reject(error)));
        failedQueue = [];
    };

    instance.interceptors.response.use(
        (response) => response,
        async (error) => {
            const originalRequest: RetriableConfig | undefined = error.config;

            if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
                if (isRefreshing) {
                    return new Promise<void>((resolve, reject) => {
                        failedQueue.push({ resolve, reject });
                    }).then(() => instance(originalRequest));
                }

                originalRequest._retry = true;
                isRefreshing = true;

                try {
                    await axios.post("/api/refresh-token", {}, { withCredentials: true });
                    processQueue(null, true);
                    return instance(originalRequest);
                } catch (refreshError) {
                    processQueue(refreshError, false);
                    return Promise.reject(refreshError);
                } finally {
                    isRefreshing = false;
                }
            }

            return Promise.reject(error);
        }
    );

    return instance;
};
