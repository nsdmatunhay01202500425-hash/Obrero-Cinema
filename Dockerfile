FROM node:22-alpine AS frontend
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build
FROM maven:3.9-eclipse-temurin-21 AS backend
WORKDIR /build/backend
COPY backend/pom.xml ./
COPY backend/src ./src
RUN mvn -q -DskipTests package
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=backend /build/backend/target/obrero-cinema-1.0.0.jar app.jar
COPY --from=frontend /build/frontend/dist ./frontend/dist
ENV STATIC_DIR=/app/frontend/dist
EXPOSE 8080
USER 10001
ENTRYPOINT ["java","-jar","app.jar"]
