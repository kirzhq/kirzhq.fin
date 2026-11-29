package com.kirzhq.finances.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.config.annotation.CorsRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.stream.Stream;

@Configuration
public class WebConfig implements WebMvcConfigurer {

    @Value("${app.cors.allowed-origins:http://localhost:5173}")
    private String allowedOrigins;

    @Value("${app.shortcut.extension-origins:}")
    private String extensionOrigins;

    @Override
    public void addCorsMappings(CorsRegistry registry) {
        String[] shortcutOrigins = Stream.of(allowedOrigins, extensionOrigins)
                .flatMap(origins -> Stream.of(origins.split(",")))
                .map(String::strip)
                .filter(origin -> !origin.isEmpty())
                .distinct()
                .toArray(String[]::new);

        registry.addMapping("/api/shortcut/**")
                .allowedOrigins(shortcutOrigins)
                .allowedMethods("GET", "POST", "OPTIONS")
                .allowedHeaders("*");

        registry.addMapping("/api/**")
                .allowedOrigins(allowedOrigins.split(","))
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*");
    }
}
